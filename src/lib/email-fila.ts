import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendResendEmail } from './ideias-email';
import { noExpediente, type Expediente } from './expediente';

/*
 * Fila dos e-mails da equipe (pedido da Kim: chega de e-mail um atrás do outro).
 * O que sai "na hora" (ajuste pedido, demanda urgente, mensagens sem resposta…) entra aqui e espera
 * 2 minutos sem outro e-mail para a mesma pessoa (no máximo 10). Um só: vai como era. Vários: viram um e-mail só.
 * Quem esvazia a fila: /api/notify/dispatch, chamado pelo banco a cada 2 min quando tem algo esperando.
 *
 * Fora do expediente da pessoa (pedido da Kim): o e-mail espera na fila e sai quando ela começa a trabalhar,
 * tudo junto num e-mail só (ex.: cliente aprovou às 21h → a Carol recebe às 13h do dia seguinte).
 * Kim e João (admin) recebem na hora, como antes.
 */

type Pessoa = Expediente & { id: string; email: string | null; role: string | null };

/** Quem é da equipe (não admin) e está fora do horário agora: o e-mail dela espera. */
async function pessoasFora(admin: SupabaseClient) {
  const { data } = await admin.from('profiles').select('id, email, role, whatsapp, delivery_days, delivery_hours');
  const porEmail = new Map<string, Pessoa>();
  const fora = new Set<string>();
  for (const p of (data ?? []) as Pessoa[]) {
    if (p.email) porEmail.set(p.email.trim().toLowerCase(), p);
    if (p.role !== 'admin' && !noExpediente(p)) fora.add(p.id);
  }
  return { porEmail, fora };
}

/**
 * Entrega um aviso para vários endereços: quem está no expediente (ou não é da equipe) recebe agora, por send;
 * quem está fora do horário fica na fila e recebe junto com o resto quando começar a trabalhar.
 */
export async function entregarNoExpediente(admin: SupabaseClient, to: string[], m: { tag: string; subject: string; html: string; text: string; key: string },
  send: (to: string[]) => Promise<void>) {
  const { porEmail, fora } = await pessoasFora(admin);
  const agora: string[] = [];
  for (const e of to) {
    const p = porEmail.get(e.trim().toLowerCase());
    if (p && fora.has(p.id) && await enfileirarEmail(admin, { profileId: p.id, to: e, tag: m.tag, subject: m.subject, html: m.html, text: m.text, key: `${m.key}:${e.toLowerCase()}` })) continue;
    agora.push(e);
  }
  if (agora.length) await send(agora);
}

const QUIET_MS = 2 * 60e3;
const MAX_WAIT_MS = 10 * 60e3;
const MAX_TENTATIVAS = 3;

type Item = { id: string; profile_id: string | null; para: string; tag: string; assunto: string; html: string; texto: string; created_at: string; tentativas: number };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Põe o e-mail na fila. false: não deu para enfileirar (quem chamou manda direto). Mesma chave não entra duas vezes. */
export async function enfileirarEmail(admin: SupabaseClient, m: { profileId?: string | null; to: string; tag: string; subject: string; html: string; text: string; key: string }) {
  const { error } = await admin.from('email_fila').insert({
    profile_id: m.profileId ?? null, para: m.to.trim(), tag: m.tag, assunto: m.subject, html: m.html, texto: m.text, chave: m.key.slice(0, 300),
  });
  return !error || error.code === '23505';
}

/** Já saiu (ou está na fila) um e-mail com essa tag para a pessoa hoje? (horário de Brasília) */
export async function jaMandouHoje(admin: SupabaseClient, profileId: string, tag: string) {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const { count } = await admin.from('email_fila').select('id', { count: 'exact', head: true })
    .eq('profile_id', profileId).eq('tag', tag).gte('created_at', `${hoje}T03:00:00Z`);
  return (count ?? 0) > 0;
}

/** Esvazia a fila: um e-mail por pessoa, juntando o que chegou junto. */
export async function enviarFilaEmails(admin: SupabaseClient) {
  const res = { sent: 0, failed: 0, waiting: 0 };
  // envio que travou no meio volta para a fila
  await admin.from('email_fila').update({ status: 'pending' }).eq('status', 'sending').lt('created_at', new Date(Date.now() - 15 * 60e3).toISOString());
  const { data, error } = await admin.from('email_fila').select('id, profile_id, para, tag, assunto, html, texto, created_at, tentativas')
    .or(`status.eq.pending,and(status.eq.failed,tentativas.lt.${MAX_TENTATIVAS})`).order('created_at').limit(200);
  if (error) throw error;

  const { fora } = await pessoasFora(admin);
  const porPessoa = new Map<string, Item[]>();
  for (const it of (data ?? []) as Item[]) {
    // fora do expediente: espera (sai tudo junto quando a pessoa começar)
    if (it.profile_id && fora.has(it.profile_id)) { res.waiting++; continue; }
    const k = it.para.toLowerCase();
    porPessoa.set(k, [...(porPessoa.get(k) ?? []), it]);
  }
  const now = Date.now();
  for (const list of porPessoa.values()) {
    const t = list.map((i) => new Date(i.created_at).getTime());
    if (now - Math.max(...t) < QUIET_MS && now - Math.min(...t) < MAX_WAIT_MS) { res.waiting += list.length; continue; }
    const meus: Item[] = [];
    for (const it of list) {
      const { data: ok } = await admin.from('email_fila').update({ status: 'sending', tentativas: it.tentativas + 1 })
        .eq('id', it.id).in('status', ['pending', 'failed']).select('id');
      if (ok?.length) meus.push(it);
    }
    if (!meus.length) continue;
    const ids = meus.map((i) => i.id);
    try {
      const mail = meus.length === 1 ? { subject: meus[0].assunto, html: meus[0].html, text: meus[0].texto } : juntar(meus);
      const idem = `fila-${createHash('sha1').update([...ids].sort().join(',')).digest('hex')}`;
      await sendResendEmail({ to: [meus[0].para], ...mail }, idem);
      await admin.from('email_fila').update({ status: 'sent', enviado_em: new Date().toISOString(), erro: null }).in('id', ids);
      res.sent += meus.length;
    } catch (e) {
      await admin.from('email_fila').update({ status: 'failed', erro: (e instanceof Error ? e.message : String(e)).slice(0, 500) }).in('id', ids);
      res.failed += meus.length;
    }
  }
  return res;
}

/** Vários avisos para a mesma pessoa num e-mail só: a lista no topo e cada aviso inteiro (em texto) embaixo. */
function juntar(items: Item[]) {
  const n = items.length;
  const urgente = items.some((i) => i.assunto.startsWith('🚨'));
  const limpo = (s: string) => s.replace(/^🚨\s*/, '');
  const subject = `${urgente ? '🚨 ' : ''}${n} avisos do Aprova: ${items.slice(0, 2).map((i) => limpo(i.assunto)).join(' · ')}${n > 2 ? ` e mais ${n - 2}` : ''}`;
  // o texto de cada aviso começa com "Oi, Fulana!": fica só no topo
  const oi = items[0].texto.match(/^Oi, [^\n]*!/)?.[0] ?? 'Oi!';
  const corpo = (t: string) => t.replace(/^Oi, [^\n]*!\s*/, '').trim();
  const linkar = (s: string) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#7A5A47;font-weight:600">$1</a>');
  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#fff;padding:18px 22px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">${n} AVISOS</span></td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.55">
<p style="margin:0 0 10px">${esc(oi)} Juntei ${n} avisos num e-mail só:</p>
<ol style="margin:0 0 18px;padding-left:20px;font-size:14px">${items.map((i) => `<li><b>${esc(limpo(i.assunto))}</b></li>`).join('')}</ol>
${items.map((i, k) => `<div style="border-top:1px solid #E8E4E0;padding-top:14px;margin-top:${k ? 10 : 0}px">
<p style="margin:0 0 4px;font-size:11px;letter-spacing:1px;color:#8C8781;text-transform:uppercase">${k + 1} de ${n}${i.tag ? ` · ${esc(i.tag)}` : ''}</p>
<p style="margin:0 0 8px;font-size:16px;font-weight:600">${esc(limpo(i.assunto))}</p>
<div style="font-size:14px;white-space:pre-wrap;line-height:1.6">${linkar(corpo(i.texto))}</div></div>`).join('\n')}
</td></tr></table>
<p style="font-size:11.5px;color:#B5B0AA;margin:14px 0 0">Aviso automático do Aguiar&amp;Co Aprova. Avisos que chegam juntos vêm num e-mail só.</p>
</td></tr></table></body></html>`;
  const text = [`${oi} Juntei ${n} avisos num e-mail só:`, ...items.map((i, k) => `${k + 1}. ${limpo(i.assunto)}`),
    ...items.map((i, k) => `\n— ${k + 1} de ${n}: ${limpo(i.assunto)} —\n${corpo(i.texto)}`)].join('\n');
  return { subject, html, text };
}
