import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { TYPES } from './constants';
import { fmtDay } from './format';
import { materialsOf } from './media';
import { quemAgenda, toAgendadores } from './agenda-divisao';
import type { Client, Post } from './types';
import { isWhatsappNote } from './whatsapp-note';
import { entregarNoExpediente, enviarFilaEmails } from './email-fila';

type OutboxKind = 'approval' | 'adjustment' | 'rejection' | 'comment';
type OutboxRow = { id: string; post_id: string; client_id: string; channel: 'email' | 'whatsapp'; attempts: number; kind?: OutboxKind; comment_id?: string | null; created_at: string };
type Result = { processed: number; sent: number; failed: number; waiting: number };

const MAX_ATTEMPTS = 3;
/** Aprovações do mesmo cliente esperam 2 min de calma (no máximo 10) e saem num e-mail só. */
const QUIET_MS = 2 * 60e3;
const MAX_WAIT_MS = 10 * 60e3;
/** Aprovações (o e-mail para quem agenda): saem 30 min depois da primeira, com tudo o que foi aprovado nesse tempo, de todos os clientes (pedido da Kim). */
const APROVACAO_ESPERA_MS = 30 * 60e3;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * Envia os avisos pendentes da fila (notification_outbox).
 * Chamado pelo banco (pg_net) logo depois que o cliente aprova, pede
 * alteração, reprova ou comenta.
 * Falha de um canal vira registro em activity_logs e nova tentativa depois;
 * nunca afeta a aprovação, que já foi gravada.
 */
export async function dispatchNotifications(admin: SupabaseClient, siteUrl: string): Promise<Result> {
  const res: Result = { processed: 0, sent: 0, failed: 0, waiting: 0 };

  // envio que travou no meio (servidor caiu) volta para a fila
  await admin.from('notification_outbox').update({ status: 'pending' })
    .eq('status', 'sending').lt('created_at', new Date(Date.now() - 10 * 60e3).toISOString());

  const { data: rows, error } = await admin.from('notification_outbox')
    .select('*')
    .or(`status.eq.pending,and(status.eq.failed,attempts.lt.${MAX_ATTEMPTS})`)
    .order('created_at').limit(50);
  if (error) throw error;

  const all = (rows ?? []) as OutboxRow[];
  const isApproval = (r: OutboxRow) => (r.kind ?? 'approval') === 'approval' && r.channel === 'email';

  // WhatsApp para a equipe ainda não existe: falha registrada como antes
  for (const row of all.filter((r) => r.channel !== 'email')) {
    if (!(await claim(admin, row))) continue;
    res.processed++;
    await markFailed(admin, [row], new Error('WhatsApp ainda não está configurado.'));
    res.failed++;
  }

  // pedido de alteração, reprovação e comentário: também juntos por cliente (2 min de calma, no máximo 10)
  const msgByClient = new Map<string, OutboxRow[]>();
  for (const r of all.filter((r) => !isApproval(r) && r.channel === 'email')) msgByClient.set(r.client_id, [...(msgByClient.get(r.client_id) ?? []), r]);
  for (const list of msgByClient.values()) {
    if (!ready(list)) { res.waiting += list.length; continue; }
    const claimed: OutboxRow[] = [];
    for (const r of list) if (await claim(admin, r)) claimed.push(r);
    if (!claimed.length) continue;
    res.processed += claimed.length;
    try {
      await sendClientMessages(admin, claimed, siteUrl);
      await markSent(admin, claimed);
      res.sent += claimed.length;
    } catch (e) {
      await markFailed(admin, claimed, e);
      res.failed += claimed.length;
    }
  }

  // aprovações: todas juntas (de todos os clientes), 30 min depois da primeira: quem agenda recebe um e-mail só,
  // com uma seção por cliente (pedido da Kim)
  const aprovacoes = all.filter(isApproval);
  for (const list of aprovacoes.length ? [aprovacoes] : []) {
    if (!readyAprovacao(list)) { res.waiting += list.length; continue; }
    const claimed: OutboxRow[] = [];
    for (const r of list) if (await claim(admin, r)) claimed.push(r);
    if (!claimed.length) continue;
    res.processed += claimed.length;
    try {
      await sendApprovalGroup(admin, claimed, siteUrl);
      await markSent(admin, claimed);
      res.sent += claimed.length;
    } catch (e) {
      await markFailed(admin, claimed, e);
      res.failed += claimed.length;
    }
  }

  // e-mails da equipe que esperam na fila (ajuste, urgente, mensagens…): um por pessoa
  try {
    const f = await enviarFilaEmails(admin);
    res.sent += f.sent; res.failed += f.failed; res.waiting += f.waiting;
  } catch { /* a fila tenta de novo na próxima chamada */ }
  return res;
}

/** Já deu o tempo: 2 min sem aviso novo do cliente, ou 10 min desde o primeiro. */
function ready(list: OutboxRow[]) {
  const now = Date.now();
  const t = list.map((r) => new Date(r.created_at).getTime());
  return now - Math.max(...t) >= QUIET_MS || now - Math.min(...t) >= MAX_WAIT_MS;
}

/** Aprovações: 30 min desde a primeira da leva (o que chegar nesse tempo vai junto). */
function readyAprovacao(list: OutboxRow[]) {
  return Date.now() - Math.min(...list.map((r) => new Date(r.created_at).getTime())) >= APROVACAO_ESPERA_MS;
}

/** "Trava" a linha: se outra chamada já pegou, devolve false (evita e-mail duplicado). */
async function claim(admin: SupabaseClient, row: OutboxRow) {
  const { data } = await admin.from('notification_outbox')
    .update({ status: 'sending', attempts: row.attempts + 1 })
    .eq('id', row.id).in('status', ['pending', 'failed']).select('id');
  return !!data?.length;
}

async function markSent(admin: SupabaseClient, rows: OutboxRow[]) {
  await admin.from('notification_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), last_error: null })
    .in('id', rows.map((r) => r.id));
}

async function markFailed(admin: SupabaseClient, rows: OutboxRow[], e: unknown) {
  const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
  for (const row of rows) {
    await admin.from('notification_outbox').update({ status: 'failed', last_error: msg }).eq('id', row.id);
    const canal = row.channel === 'email' ? 'e-mail' : 'WhatsApp';
    await admin.from('activity_logs').insert({
      client_id: row.client_id, post_id: row.post_id, type: 'aviso_falhou', actor: 'Sistema', meta: canal,
      action_text: `Falha ao avisar a equipe por ${canal} (tentativa ${row.attempts + 1}/${MAX_ATTEMPTS}): ${msg}`,
    });
  }
}

async function sendResend(mail: { from: string; to: string[]; subject: string; html: string; text: string }, key: string, idem: string) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idem },
    body: JSON.stringify(mail),
  });
  if (!r.ok) {
    let msg = `Resend respondeu ${r.status}`;
    try { const j = await r.json(); if (j?.message) msg += `: ${j.message}`; } catch { /* corpo vazio */ }
    throw new Error(msg);
  }
}

/** Cliente pediu alteração, reprovou ou comentou: avisa a equipe (CLIENT_ALERT_EMAIL). Vários do mesmo cliente: um e-mail só. */
async function sendClientMessages(admin: SupabaseClient, rows: OutboxRow[], siteUrl: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFY_EMAIL_FROM;
  const to = (process.env.CLIENT_ALERT_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!key) throw new Error('RESEND_API_KEY não configurada.');
  if (!from) throw new Error('NOTIFY_EMAIL_FROM não configurado.');
  if (!to.length) throw new Error('CLIENT_ALERT_EMAIL não configurado.');
  const parts: ClientMsg[] = [];
  for (const row of rows) {
    const m = await clientMessageOf(admin, row, siteUrl);
    if (m) parts.push(m);
  }
  if (!parts.length) return;
  const mail = parts.length === 1 ? clientMessageEmail(parts[0]) : clientMessagesDigestEmail(parts, siteUrl);
  const idem = rows.length === 1 ? `client-msg-${rows[0].id}` : `client-msg-${createHash('sha1').update(rows.map((r) => r.id).sort().join(',')).digest('hex')}`;
  // fora do expediente, a pessoa recebe quando começar a trabalhar (junto com o resto)
  await entregarNoExpediente(admin, to, { tag: 'CLIENTE', ...mail, key: idem }, (agora) => sendResend({ from, to: agora, ...mail }, key, `${idem}-${agora.join(',').length}`));
}

type ClientMsg = Parameters<typeof clientMessageEmail>[0] & { clientId: string };

/** Monta o aviso de uma linha da fila (null: post ou mensagem excluídos). */
async function clientMessageOf(admin: SupabaseClient, row: OutboxRow, siteUrl: string): Promise<ClientMsg | null> {

  const { data: post, error } = await admin.from('posts')
    .select('id, title, format, version, client_id, clients(name, revision_limit)').eq('id', row.post_id).maybeSingle();
  if (error) throw error;
  if (!post) return null;
  const { data: msg } = row.comment_id
    ? await admin.from('comments').select('author_name, kind, content, created_at').eq('id', row.comment_id).maybeSingle()
    : { data: null };
  if (!msg) return null;

  // rodada de alteração (para saber se já passou do combinado)
  let round: { n: number; limit: number } | null = null;
  const client = (Array.isArray(post.clients) ? post.clients[0] : post.clients) as { name: string; revision_limit: number | null } | null;
  if (row.kind === 'adjustment') {
    const { count } = await admin.from('comments').select('id', { count: 'exact', head: true })
      .eq('post_id', post.id).eq('author_role', 'client').eq('kind', 'adjustment').eq('agency_error', false)
      .lte('created_at', msg.created_at);
    round = { n: count ?? 1, limit: client?.revision_limit ?? 2 };
  }
  return {
    clientId: post.client_id,
    kind: row.kind as Exclude<OutboxKind, 'approval'>, clientName: client?.name ?? 'Cliente', author: msg.author_name,
    title: post.title, format: TYPES[post.format as Post['format']]?.label ?? post.format, version: post.version,
    content: msg.content, round, url: `${siteUrl.replace(/\/$/, '')}/dashboard/clientes/${post.client_id}?post=${post.id}`,
  };
}

/** Vários avisos do mesmo cliente (ex.: pediu alteração em 4 posts): um e-mail com todos. */
export function clientMessagesDigestEmail(ms: ClientMsg[], siteUrl: string) {
  const cname = ms[0].clientName;
  const n = ms.length;
  const conta = (k: ClientMsg['kind']) => ms.filter((m) => m.kind === k).length;
  const partes = [
    conta('adjustment') ? `${conta('adjustment')} ${conta('adjustment') === 1 ? 'pedido de alteração' : 'pedidos de alteração'}` : '',
    conta('rejection') ? `${conta('rejection')} ${conta('rejection') === 1 ? 'reprovação' : 'reprovações'}` : '',
    conta('comment') ? `${conta('comment')} ${conta('comment') === 1 ? 'comentário' : 'comentários'}` : '',
  ].filter(Boolean);
  const resumo = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0];
  const subject = `${cname}: ${resumo}`;
  const head = { adjustment: ['pediu alteração', '#B26A00', '#FFF3E0'], rejection: ['reprovou (não publicar)', '#C62828', '#FDE3E1'], comment: ['comentou', '#555250', '#F3EAE3'] } as const;
  const roundTxt = (m: ClientMsg) => m.round ? `${m.round.n}ª alteração deste conteúdo${m.round.n > m.round.limit ? ` · passou do limite de ${m.round.limit} (rodada extra, cobrada à parte)` : ` de ${m.round.limit} combinadas`}` : '';
  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">APROVA</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">
<p style="margin:0 0 14px"><b>${esc(cname)}</b> mandou ${esc(resumo)}.</p>
${ms.map((m, i) => {
    const [lead, color, bg] = head[m.kind];
    const extra = m.round && m.round.n > m.round.limit;
    const who = m.author && m.author !== m.clientName ? `${m.author} ` : '';
    return `<div style="border-top:1px solid #E8E4E0;padding-top:14px;margin-top:${i ? 10 : 0}px">
<p style="margin:0 0 4px;font-size:12px;color:#8C8781;text-transform:uppercase;letter-spacing:1px">${i + 1} de ${n} · ${esc(m.format)}${m.version > 1 ? ` · versão ${m.version}` : ''}</p>
<p style="margin:0 0 8px;font-size:16px;font-weight:600">${esc(m.title)} <span style="font-weight:400;font-size:13px;color:${color}">· ${esc(who)}${esc(lead)}</span></p>
<div style="background:${bg};border-left:4px solid ${color};border-radius:10px;padding:10px 12px;margin:0 0 8px;font-size:14px;white-space:pre-wrap">${esc(m.content)}</div>
${roundTxt(m) ? `<p style="margin:0 0 6px;font-size:12.5px;color:${extra ? '#C62828' : '#8C8781'}">${extra ? '<b>' : ''}${esc(roundTxt(m))}${extra ? '</b>' : ''}</p>` : ''}
<p style="margin:0"><a href="${esc(m.url)}" style="color:#7A5A47;font-weight:600;font-size:13px">Abrir no Aprova →</a></p></div>`;
  }).join('\n')}
<p style="margin:18px 0 0"><a href="${esc(`${siteUrl.replace(/\/$/, '')}/dashboard/clientes/${ms[0].clientId}`)}" style="display:block;background:#2C2C2C;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:999px;text-align:center">Abrir o cliente no Aprova</a></p>
</td></tr></table>
<p style="font-size:11.5px;color:#B5B0AA;margin:14px 0 0">Aviso automático do Aguiar&amp;Co Aprova. Avisos do mesmo cliente que chegam juntos vêm num e-mail só.</p>
</td></tr></table></body></html>`;
  const text = [`${cname} mandou ${resumo}.`, ...ms.map((m, i) => `\n— ${i + 1} de ${n}: ${m.title} (${m.format}) · ${head[m.kind][0]} —\n${m.content}${roundTxt(m) ? `\n${roundTxt(m)}` : ''}\n${m.url}`)].join('\n');
  return { subject, html, text };
}

export function clientMessageEmail(m: {
  kind: 'adjustment' | 'rejection' | 'comment'; clientName: string; author: string; title: string; format: string;
  version: number; content: string; round: { n: number; limit: number } | null; url: string;
}) {
  const head = {
    adjustment: { verb: 'pediu alteração em', lead: 'pediu alteração', color: '#B26A00', bg: '#FFF3E0' },
    rejection: { verb: 'reprovou', lead: 'reprovou um conteúdo (não publicar)', color: '#C62828', bg: '#FDE3E1' },
    comment: { verb: 'comentou em', lead: 'deixou um comentário', color: '#555250', bg: '#F3EAE3' },
  }[m.kind];
  const extra = m.round && m.round.n > m.round.limit;
  const roundTxt = m.round ? `${m.round.n}ª alteração deste conteúdo${extra ? ` · passou do limite de ${m.round.limit} (rodada extra, cobrada à parte)` : ` de ${m.round.limit} combinadas`}` : '';
  const who = m.author && m.author !== m.clientName ? `${m.author} (${m.clientName})` : m.clientName;
  const subject = `${m.clientName} ${head.verb} “${m.title}”`;
  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">APROVA</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px"><b>${esc(who)}</b> ${esc(head.lead)}.</p>
<p style="margin:0 0 4px;font-size:12px;color:#8C8781;text-transform:uppercase;letter-spacing:1px">${esc(m.format)}${m.version > 1 ? ` · versão ${m.version}` : ''}</p>
<p style="margin:0 0 14px;font-size:17px;font-weight:600">${esc(m.title)}</p>
<div style="background:${head.bg};border-left:4px solid ${head.color};border-radius:10px;padding:12px 14px;margin:0 0 12px;font-size:14px;white-space:pre-wrap">${esc(m.content)}</div>
${roundTxt ? `<p style="margin:0 0 16px;font-size:13px;color:${extra ? '#C62828' : '#8C8781'}">${extra ? '<b>' : ''}${esc(roundTxt)}${extra ? '</b>' : ''}</p>` : ''}
<a href="${esc(m.url)}" style="display:block;background:#2C2C2C;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:999px;text-align:center">Abrir no Aprova</a>
</td></tr></table>
<p style="font-size:11.5px;color:#B5B0AA;margin:14px 0 0">Aviso automático do Aguiar&amp;Co Aprova.</p>
</td></tr></table></body></html>`;
  const text = [`${who} ${head.lead}.`, `${m.format}: ${m.title}${m.version > 1 ? ` (versão ${m.version})` : ''}`, '', m.content, roundTxt ? `\n${roundTxt}` : '', `\nAbrir no Aprova: ${m.url}`].filter((x) => x !== null).join('\n');
  return { subject, html, text };
}

type ApprovalClient = Pick<Client, 'name' | 'instagram' | 'segment' | 'collab_ig' | 'aviso_agendar'>;

/** Manda as aprovações de um cliente: um e-mail por grupo de quem agenda (normalmente um só). */
async function sendApprovalGroup(admin: SupabaseClient, rows: OutboxRow[], siteUrl: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFY_EMAIL_FROM;
  if (!key) throw new Error('RESEND_API_KEY não configurada.');
  if (!from) throw new Error('NOTIFY_EMAIL_FROM não configurado.');

  const ids = [...new Set(rows.map((r) => r.post_id))];
  const { data, error } = await admin.from('posts')
    .select('*, post_media(*), clients(name,instagram,segment,collab_ig,aviso_agendar)').in('id', ids);
  if (error) throw error;
  type P = Post & { clients: ApprovalClient | null; is_roteiro?: boolean };
  const byId = new Map(((data ?? []) as P[]).map((p) => [p.id, p]));
  // na ordem da publicação; roteiro aprovado não vai para o agendamento; post excluído fica de fora
  const posts = ids.map((id) => byId.get(id)).filter((p): p is P => !!p && !p.is_roteiro)
    .sort((x, y) => (x.scheduled_date ?? '9999').localeCompare(y.scheduled_date ?? '9999'));
  if (!posts.length) return;

  const groups = new Map<string, { to: string[]; posts: P[] }>();
  for (const p of posts) {
    const to = await approvalRecipients(admin, p);
    if (!to.length) throw new Error('SCHEDULER_EMAIL não configurado.');
    const k = to.map((e) => e.toLowerCase()).sort().join(',');
    groups.set(k, { to, posts: [...(groups.get(k)?.posts ?? []), p] });
  }
  for (const g of groups.values()) {
    const client = g.posts[0].clients;
    const variosClientes = new Set(g.posts.map((p) => p.client_id)).size > 1;
    const mail = variosClientes ? approvalMultiClientEmail(g.posts, siteUrl)
      : g.posts.length === 1 ? approvalEmail(g.posts[0], client, siteUrl) : approvalDigestEmail(g.posts, client, siteUrl);
    // mesma chave = mesmo e-mail: nova tentativa nunca duplica
    const idem = `approval-${createHash('sha1').update(g.posts.map((p) => p.id).sort().join(',') + rows.map((r) => r.id).sort().join(',')).digest('hex')}`;
    await entregarNoExpediente(admin, g.to, { tag: 'APROVADO', ...mail, key: idem }, (agora) => sendResend({ from, to: agora, ...mail }, key, `${idem}-${agora.join(',').length}`));
  }
}

/**
 * Quem recebe o aviso de aprovação: só quem agenda aquele post, pela divisão
 * de Equipe → Agenda (ex.: cliente da Carol não vai para a Duda).
 * Endereços do SCHEDULER_EMAIL que não são de ninguém que agenda (ex.: cópia
 * da diretoria) continuam recebendo tudo. Sem ninguém marcado como "Agenda",
 * vale a lista do SCHEDULER_EMAIL inteira, como antes.
 */
async function approvalRecipients(admin: SupabaseClient, post: { client_id: string | null; format?: string | null }) {
  const lista = (process.env.SCHEDULER_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const { data: team } = await admin.from('profiles').select('*').eq('does_scheduling', true);
  const rows = (team ?? []) as (Parameters<typeof toAgendadores>[0][number] & { email?: string | null })[];
  const ags = toAgendadores(rows);
  if (!ags.length) return lista;
  const emailDe = new Map(rows.map((r) => [r.id, (r.email ?? '').trim()]));
  const deQuemAgenda = new Set([...emailDe.values()].filter(Boolean).map((e) => e.toLowerCase()));
  const responsaveis = quemAgenda(post, ags).map((id) => emailDe.get(id) ?? '').filter(Boolean);
  const copias = lista.filter((e) => !deQuemAgenda.has(e.toLowerCase()));
  const seen = new Set<string>();
  return [...responsaveis, ...copias].filter((e) => !seen.has(e.toLowerCase()) && !!seen.add(e.toLowerCase()));
}

const shell = (body: string, foot: string) => `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">APROVA</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">
${body}
</td></tr></table>
<p style="font-size:11.5px;color:#B5B0AA;margin:14px 0 0">${foot}</p>
</td></tr></table></body></html>`;

const FOOT = 'Aviso automático do Aguiar&amp;Co Aprova. Aprovar de novo o mesmo conteúdo não gera e-mail repetido.';

/** Avisos do cliente (valem para todos os posts dele): HTML e texto. */
function clientNotes(client: ApprovalClient | null) {
  const html = [
    client?.aviso_agendar ? `<div style="background:#FDE3E1;color:#8E1B1B;border:2px solid #C62828;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:14px;white-space:pre-wrap"><b style="color:#C62828">⚠ Atenção ao agendar este cliente:</b>\n${esc(client.aviso_agendar)}</div>` : '',
    client?.collab_ig ? `<div style="background:#F3EAE3;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:13px;line-height:1.6"><b style="color:#7A5A47">Ao publicar, peça collab:</b> convide ${esc(client.collab_ig)} como colaborador neste post (a cliente decide se aceita).</div>` : '',
  ].join('');
  const text = [
    client?.aviso_agendar ? `\nATENÇÃO AO AGENDAR ESTE CLIENTE:\n${client.aviso_agendar}` : '',
    client?.collab_ig ? `\nAO PUBLICAR, PEÇA COLLAB: convide ${client.collab_ig} como colaborador neste post.` : '',
  ].filter(Boolean);
  return { html, text };
}

/** Um conteúdo aprovado: título, data, observação, marcações e materiais. */
function postBlock(post: Post, client: ApprovalClient | null) {
  const fmt = TYPES[post.format]?.label ?? post.format;
  const mats = materialsOf(post);
  const due = post.scheduled_date ? fmtDay(post.scheduled_date) : null;
  const beauty = client?.segment === 'beleza';
  const note = (post.schedule_note ?? '').trim();
  const wa = isWhatsappNote(note);

  const btn = (href: string, label: string, bg: string) =>
    `<a href="${esc(href)}" style="display:block;background:${bg};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:999px;text-align:center;margin:0 0 8px">${esc(label)}</a>`;
  const matLinks = mats.filter((m) => m.downloadUrl || m.openUrl).map((m) => {
    const bg = m.kind === 'cover' ? '#7A5A47' : m.kind === 'video' ? '#2C2C2C' : '#555250';
    return m.downloadUrl ? btn(m.downloadUrl, m.downloadLabel, bg) : btn(m.openUrl!, `Abrir ${m.label.toLowerCase()}`, bg);
  }).join('');

  const html = `<p style="margin:0 0 4px;font-size:12px;color:#8C8781;text-transform:uppercase;letter-spacing:1px">${esc(fmt)}</p>
<p style="margin:0 0 6px;font-size:17px;font-weight:600">${esc(post.title)}</p>
<p style="margin:0 0 16px;font-size:13px;color:#8C8781">${due ? `Publicação prevista: <b style="color:#2C2C2C">${esc(due)}</b> · ` : ''}Aprovado por ${esc(post.decided_by ?? 'cliente')}</p>
${note ? (wa
  ? `<div style="background:#FDE3E1;color:#8E1B1B;border:2px solid #C62828;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:14px;white-space:pre-wrap"><b style="color:#C62828">⚠ ATENÇÃO: combinado com o cliente pelo WhatsApp. Agende exatamente assim:</b>\n${esc(note)}</div>`
  : `<div style="background:#F7E6DC;color:#6B3A23;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:13px;white-space:pre-wrap"><b>Antes de agendar, leia:</b>\n${esc(note)}</div>`) : ''}
${beauty ? `<div style="background:#F3EAE3;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:13px;line-height:1.6"><b style="color:#7A5A47">Antes de publicar, faça as marcações</b><br>
<b>1. Não esqueça de marcar na publicação a profissional que fez o procedimento:</b> ${post.featured_professional ? esc(post.featured_professional) : 'o @ dela não foi informado no envio, confira no material quem fez e marque.'}<br>
<b>2. Marque também o cliente:</b> ${client?.instagram ? esc(client.instagram) : 'o @ do cliente não está cadastrado no Aprova. Se ele tiver Instagram, procure e marque.'}</div>` : ''}
${matLinks ? `<p style="margin:0 0 8px;font-size:12px;color:#555250;font-weight:600;letter-spacing:1px;text-transform:uppercase">Materiais</p>${matLinks}` : ''}`;

  const text = [
    `${post.title} (${fmt})`,
    due ? `Publicação prevista: ${due}` : '',
    note ? `\n${wa ? 'ATENÇÃO: COMBINADO COM O CLIENTE PELO WHATSAPP. AGENDE EXATAMENTE ASSIM:' : 'ANTES DE AGENDAR, LEIA:'}\n${note}` : '',
    beauty ? `\nANTES DE PUBLICAR, FAÇA AS MARCAÇÕES:\n1. Marque a profissional que fez o procedimento: ${post.featured_professional || 'confira no material quem fez e marque'}\n2. Marque também o cliente: ${client?.instagram || 'procure o @ do cliente no Instagram e marque'}` : '',
    ...mats.map((m) => `${m.downloadLabel}: ${m.downloadUrl ?? m.openUrl ?? ''}`),
  ].filter(Boolean).join('\n');
  return { html, text, wa };
}

export function approvalEmail(post: Post, client: ApprovalClient | null, siteUrl: string) {
  const cname = client?.name ?? 'Cliente';
  const queue = `${siteUrl.replace(/\/$/, '')}/dashboard/agendamento`;
  const b = postBlock(post, client);
  const cn = clientNotes(client);
  const subject = b.wa
    ? `${cname} aprovou “${post.title}” pelo WhatsApp: leia a observação antes de agendar`
    : post.aprovado_interno ? `Aguiar&Co aprovou “${post.title}” (${cname}), pronto para agendar`
    : `${cname} aprovou “${post.title}”, pronto para agendar`;
  const lead = post.aprovado_interno ? `A Aguiar&amp;Co aprovou um conteúdo de <b>${esc(cname)}</b> (aprovação recebida por e-mail).` : `<b>${esc(cname)}</b> aprovou um conteúdo.`;
  const html = shell(`<p style="margin:0 0 12px">${lead} Ele já está na fila de agendamento.</p>
${b.html}
${cn.html}
<p style="margin:16px 0 0"><a href="${esc(queue)}" style="color:#7A5A47;font-weight:600">Abrir a fila de agendamento →</a></p>`, FOOT);
  const text = [
    `${post.aprovado_interno ? `A Aguiar&Co aprovou um conteúdo de ${cname}` : `${cname} aprovou um conteúdo`}. Já está na fila de agendamento.`,
    '', b.text, ...cn.text, `\nFila de agendamento: ${queue}`,
  ].join('\n');
  return { subject, html, text };
}

/** Vários conteúdos do mesmo cliente aprovados juntos: um e-mail só, com todos. */
/** Aprovações de vários clientes num e-mail só: um resumo em cima e uma seção por cliente. */
export function approvalMultiClientEmail(posts: (Post & { clients: ApprovalClient | null })[], siteUrl: string) {
  const queue = `${siteUrl.replace(/\/$/, '')}/dashboard/agendamento`;
  const porCliente = new Map<string, (Post & { clients: ApprovalClient | null })[]>();
  for (const p of posts) porCliente.set(p.client_id, [...(porCliente.get(p.client_id) ?? []), p]);
  const grupos = [...porCliente.values()].sort((a, b) => (a[0].clients?.name ?? '').localeCompare(b[0].clients?.name ?? '', 'pt-BR'));
  const n = posts.length;
  const anyWa = posts.some((p) => postBlock(p, p.clients).wa);
  const subject = `${n} conteúdos aprovados de ${grupos.length} clientes, prontos para agendar${anyWa ? ' · leia as observações' : ''}`;
  const resumo = `<ul style="margin:0 0 18px;padding-left:20px;font-size:14px">${grupos.map((g) => `<li><b>${esc(g[0].clients?.name ?? 'Cliente')}</b>: ${g.length} conteúdo${g.length === 1 ? '' : 's'}</li>`).join('')}</ul>`;
  const secoes = grupos.map((g) => {
    const client = g[0].clients;
    const cn = clientNotes(client);
    const blocks = g.map((p) => postBlock(p, client));
    const html = `<div style="border-top:3px solid #2C2C2C;padding-top:16px;margin-top:24px">
<p style="margin:0 0 12px;font-size:18px;font-weight:600">${esc(client?.name ?? 'Cliente')} <span style="font-size:13px;font-weight:400;color:#8C8781">· ${g.length} conteúdo${g.length === 1 ? '' : 's'}</span></p>
${cn.html}
${blocks.map((b, i) => `<div style="border-top:1px solid #E8E4E0;padding-top:16px;margin-top:${i ? 8 : 0}px"><p style="margin:0 0 6px;font-size:12px;color:#7A5A47;font-weight:600">${i + 1} de ${g.length}</p>${b.html}</div>`).join('\n')}
</div>`;
    const text = [`\n===== ${client?.name ?? 'Cliente'} (${g.length}) =====`, ...cn.text, ...blocks.map((b, i) => `\n— ${i + 1} de ${g.length} —\n${b.text}`)].join('\n');
    return { html, text };
  });
  const html = shell(`<p style="margin:0 0 10px">Foram aprovados <b>${n} conteúdos</b> de <b>${grupos.length} clientes</b>. Já estão na fila de agendamento.</p>
${resumo}
${secoes.map((x) => x.html).join('\n')}
<p style="margin:20px 0 0"><a href="${esc(queue)}" style="color:#7A5A47;font-weight:600">Abrir a fila de agendamento →</a></p>`, FOOT);
  const text = [`Foram aprovados ${n} conteúdos de ${grupos.length} clientes. Já estão na fila de agendamento.`, ...grupos.map((g) => `• ${g[0].clients?.name ?? 'Cliente'}: ${g.length}`), ...secoes.map((x) => x.text), `\nFila de agendamento: ${queue}`].join('\n');
  return { subject, html, text };
}

export function approvalDigestEmail(posts: Post[], client: ApprovalClient | null, siteUrl: string) {
  const cname = client?.name ?? 'Cliente';
  const queue = `${siteUrl.replace(/\/$/, '')}/dashboard/agendamento`;
  const blocks = posts.map((p) => postBlock(p, client));
  const cn = clientNotes(client);
  const n = posts.length;
  const interno = posts.every((p) => p.aprovado_interno);
  const anyWa = blocks.some((b) => b.wa);
  const subject = `${interno ? `Aguiar&Co aprovou ${n} conteúdos (${cname})` : `${cname} aprovou ${n} conteúdos`}, prontos para agendar${anyWa ? ' · leia as observações' : ''}`;
  const lead = interno ? `A Aguiar&amp;Co aprovou <b>${n} conteúdos</b> de <b>${esc(cname)}</b>.` : `<b>${esc(cname)}</b> aprovou <b>${n} conteúdos</b>.`;
  const list = `<ol style="margin:0 0 18px;padding-left:20px;font-size:14px">${posts.map((p) => `<li>${esc(p.title)}${p.scheduled_date ? ` <span style="color:#8C8781">· ${esc(fmtDay(p.scheduled_date))}</span>` : ''}</li>`).join('')}</ol>`;
  const html = shell(`<p style="margin:0 0 10px">${lead} Já estão na fila de agendamento.</p>
${list}
${cn.html}
${blocks.map((b, i) => `<div style="border-top:1px solid #E8E4E0;padding-top:16px;margin-top:${i ? 8 : 0}px"><p style="margin:0 0 6px;font-size:12px;color:#7A5A47;font-weight:600">${i + 1} de ${n}</p>${b.html}</div>`).join('\n')}
<p style="margin:16px 0 0"><a href="${esc(queue)}" style="color:#7A5A47;font-weight:600">Abrir a fila de agendamento →</a></p>`, FOOT);
  const text = [
    `${interno ? `A Aguiar&Co aprovou ${n} conteúdos de ${cname}` : `${cname} aprovou ${n} conteúdos`}. Já estão na fila de agendamento.`,
    ...cn.text,
    ...blocks.map((b, i) => `\n— ${i + 1} de ${n} —\n${b.text}`),
    `\nFila de agendamento: ${queue}`,
  ].join('\n');
  return { subject, html, text };
}
