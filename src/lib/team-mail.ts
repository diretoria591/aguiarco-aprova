import 'server-only';
import { headers } from 'next/headers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendResendEmail } from './ideias-email';
import { writerName } from './pedidos-roteiro';
import { textoRicoHtml } from './texto-rico';
import { assuntoUrgente, ehUrgente, tagDemandaNova, vaiParaResumo } from './email-politica';
import { createAdminClient } from './supabase/server';
import { avisarUrgente } from './whatsapp-disparos';
import { desviarDoEmail } from './aviso-equipe';
import { enfileirarEmail } from './email-fila';
import { todayYMD } from './format';

/* E-mail para alguém da equipe, no mesmo modelo dos avisos de pedidos de texto. */

async function siteUrl() {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, '');
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** E-mail simples no padrão do Aprova. Falha no e-mail nunca desfaz nada: volta como aviso. */
export async function teamMail(supabase: SupabaseClient, profileId: string | null, o: { tag: string; subject: string; lead: string; extra?: string; button: string; path: string; foot: string; key: string;
  /** prazo da demanda: até o próximo dia útil, o e-mail sai na hora; senão, vai no resumo do dia */
  due?: string | null; urgente?: boolean }) {
  if (!profileId) return undefined;
  // WhatsApp: só demanda urgente de verdade (marcada como urgente ou com prazo para hoje). Falha aqui nunca atrapalha o e-mail.
  if (tagDemandaNova(o.tag) && ehUrgente(o) && (o.urgente || /urgent|prioridade|🚨/i.test(o.subject) || (!!o.due && o.due <= todayYMD()))) {
    const admin = createAdminClient();
    const viaWhatsapp = admin ? await avisarUrgente(admin, profileId, { titulo: o.subject.replace(/^🚨\s*/, ''), due: o.due, path: o.path, key: o.key }).catch(() => false) : false;
    // já chegou pelo WhatsApp: sem e-mail repetido (a demanda continua no Aprova e no resumo do dia)
    if (viaWhatsapp) return undefined;
  }
  // menos e-mails: demanda sem pressa e rotina entram no resumo do dia (ver email-politica)
  if (vaiParaResumo(o)) return undefined;
  // um e-mail por dia: com WhatsApp, ajuste e mensagens vão por lá e o resto entra no resumo do dia (aviso-equipe)
  if (await desviarDoEmail(profileId, o).catch(() => false)) return undefined;
  o = { ...o, subject: assuntoUrgente(o) };
  const { data } = await supabase.from('profiles').select('name, nickname, email').eq('id', profileId).maybeSingle();
  const who = data as { name: string; nickname: string | null; email: string | null } | null;
  if (!who?.email) return `${who?.name ?? 'A pessoa'} não tem e-mail cadastrado.`;
  const url = `${await siteUrl()}${o.path}`;
  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#fff;padding:18px 22px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">${esc(o.tag)}</span></td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px">Oi, ${esc(writerName(who))}!</p>
<div style="background:#F3EAE3;border-radius:10px;padding:12px 14px;margin:0 0 14px">${esc(o.lead)}</div>
${o.extra ? `<div style="background:#FFF3E0;border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:14px;white-space:pre-wrap;line-height:1.6">${textoRicoHtml(o.extra)}</div>` : ''}
<p style="margin:16px 0 10px"><a href="${esc(url)}" style="display:inline-block;background:#E1CABA;color:#2C2C2C;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:999px">${esc(o.button)}</a></p>
<p style="margin:0;font-size:12.5px;color:#8C8781">${esc(o.foot)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [`Oi, ${writerName(who)}!`, '', o.lead, o.extra ?? '', '', `${o.button}: ${url}`].filter(Boolean).join('\n');
  try {
    // e-mails seguidos para a mesma pessoa viram um só (email-fila); o resumo do dia sai direto
    const admin = o.tag !== 'RESUMO DO DIA' ? createAdminClient() : null;
    if (admin && await enfileirarEmail(admin, { profileId, to: who.email, tag: o.tag, subject: o.subject, html, text, key: `${o.key}-${Date.now()}` })) return undefined;
    await sendResendEmail({ to: [who.email], subject: o.subject, html, text }, `${o.key}-${Date.now()}`);
    return undefined;
  } catch (e) {
    return `Ficou registrado, mas o e-mail não saiu: ${e instanceof Error ? e.message : String(e)}`;
  }
}
