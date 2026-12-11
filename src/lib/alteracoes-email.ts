import 'server-only';
import { firstName } from './format';
import { dayLabel } from './alteracoes';
import { textoRicoHtml } from './texto-rico';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * E-mail para quem vai fazer a alteração: novo pedido, a vez dela depois de outra pessoa
 * ou a revisão devolvendo com recado.
 */
export function demandaEmail(o: {
  to: string; kind: 'nova' | 'vez' | 'volta'; clientName: string; title: string; format: string; version: number;
  ask: string; obs?: string; obsBy?: string; due: string | null; publish: string | null; by: string; next: string | null; prevName?: string; prevNote?: string;
  backNote?: string; url: string;
  /** lembrete de prazo (o que um atraso causa para a próxima pessoa) */
  aviso?: { tone: string; title: string; text: string } | null;
  /** 'lembrete': e-mail diário de "falta pouco" / "atrasou" */
  reminder?: boolean;
  /** pedido feito pela própria equipe antes de enviar ao cliente (quem pediu) */
  internalBy?: string | null;
}) {
  const hi = firstName(o.to);
  const askWho = o.internalBy ? firstName(o.internalBy) || 'A equipe' : 'O cliente';
  const lead = o.reminder && o.aviso
    ? `Lembrete da alteração de <b>${esc(o.clientName)}</b>: <b>${esc(o.aviso.title)}</b>`
    : o.kind === 'volta'
    ? `<b>${esc(o.by)}</b> revisou a alteração de <b>${esc(o.clientName)}</b> e pediu um ajuste.`
    : o.kind === 'vez'
      ? `<b>${esc(o.prevName ?? 'A equipe')}</b> terminou a parte dela da alteração de <b>${esc(o.clientName)}</b>. <b>Agora é a sua vez.</b>`
      : o.internalBy
        ? `<b>${esc(firstName(o.internalBy) || 'A equipe')}</b> pediu uma alteração num material de <b>${esc(o.clientName)}</b> antes de ele ir para o cliente, e ${esc(firstName(o.by))} encaminhou para você.${o.next ? ` <b>Você é a primeira.</b> Quando terminar, passa para ${esc(o.next)}.` : ''}`
      : `<b>${esc(o.clientName)}</b> pediu uma alteração e ${esc(firstName(o.by))} encaminhou para você.${o.next ? ` <b>Você é a primeira.</b> Quando terminar, passa para ${esc(o.next)}.` : ''}`;
  const prazo = o.due ? `<b>Prazo: ${esc(dayLabel(o.due, true))}.</b>${o.publish ? ` A publicação é ${esc(dayLabel(o.publish, true))}.` : ''}` : '';
  const subject = o.reminder && o.aviso
    ? `${o.aviso.tone === 'late' ? 'Alteração atrasada' : 'Falta pouco'}: ${o.clientName} · “${o.title}”`
    : o.kind === 'volta'
    ? `Ajuste pedido na revisão: ${o.clientName}`
    : `Alteração para fazer: ${o.clientName}${o.due ? ` · prazo ${dayLabel(o.due)}` : ''}`;
  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#ffffff;padding:18px 22px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">ALTERAÇÃO PARA FAZER</span></td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px">Oi${hi ? `, ${esc(hi)}` : ''}!</p>
<div style="background:#F3EAE3;border-radius:10px;padding:12px 14px;margin:0 0 14px">${lead}${prazo ? `<br>${prazo}` : ''}</div>
${o.aviso ? `<div style="background:${o.aviso.tone === 'late' ? '#FDECEA' : o.aviso.tone === 'soon' ? '#FDEBDD' : '#F7F6F4'};border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:14px">${o.reminder ? '' : `<b>${esc(o.aviso.title)}</b> `}${esc(o.aviso.text)}</div>` : ''}
<p style="margin:0 0 4px;font-size:12px;color:#8C8781">${esc(o.format)} “${esc(o.title)}” · versão ${o.version}</p>
${o.ask ? `<div style="background:#FFF3E0;border-radius:10px;padding:10px 12px;margin:6px 0 14px;font-size:14px"><b style="color:#A15C07">${esc(askWho)} pediu:</b> “${esc(o.ask)}”</div>` : ''}
${o.obs ? `<div style="background:#F3EAE3;border-left:4px solid #7A5A47;border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:14px"><b style="color:#7A5A47">Observação ${o.obsBy ? `da ${esc(firstName(o.obsBy))}` : 'da revisão'}:</b> ${esc(o.obs)}</div>` : ''}
${o.prevNote ? `<div style="background:#F7F6F4;border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:14px"><b>${esc(o.prevName ?? '')}:</b> ${esc(o.prevNote)}</div>` : ''}
${o.backNote ? `<div style="background:#FDEBDD;border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:14px;white-space:pre-wrap;line-height:1.6"><b style="color:#C2560C">Recado da revisão:</b>
${textoRicoHtml(o.backNote)}</div>` : ''}
${o.ask && !o.internalBy ? `<p style="margin:0 0 14px;font-size:13.5px;background:#F7F6F4;border-radius:10px;padding:10px 12px"><b>Não entendeu o que o cliente pediu?</b> Não precisa esperar a Kim ou o João: em Minhas demandas, clique em <b>“Gerar print para o cliente”</b> e pergunte direto para ele.</p>` : ''}
<p style="margin:16px 0 10px"><a href="${esc(o.url)}" style="display:inline-block;background:#E1CABA;color:#2C2C2C;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:999px">Abrir minhas demandas</a></p>
<p style="margin:0;font-size:12.5px;color:#8C8781">Quando terminar, entregue pelo Aprova. A nova versão passa pela revisão da Kim ou do João antes de ir para o cliente.</p>
</td></tr></table>
<p style="font-size:11.5px;color:#B5B0AA;margin:14px 0 0">Aviso automático do Aguiar&amp;Co Aprova.</p>
</td></tr></table></body></html>`;
  const text = [
    `Oi${hi ? `, ${hi}` : ''}!`, '',
    o.reminder && o.aviso ? `Lembrete da alteração de ${o.clientName}: ${o.aviso.title}`
      : o.kind === 'volta' ? `${o.by} revisou a alteração de ${o.clientName} e pediu um ajuste.`
      : o.kind === 'vez' ? `${o.prevName ?? 'A equipe'} terminou a parte dela da alteração de ${o.clientName}. Agora é a sua vez.`
        : o.internalBy ? `${firstName(o.internalBy) || 'A equipe'} pediu uma alteração num material de ${o.clientName} antes de ele ir para o cliente, e ${firstName(o.by)} encaminhou para você.${o.next ? ` Você é a primeira. Quando terminar, passa para ${o.next}.` : ''}`
        : `${o.clientName} pediu uma alteração e ${firstName(o.by)} encaminhou para você.${o.next ? ` Você é a primeira. Quando terminar, passa para ${o.next}.` : ''}`,
    o.due ? `Prazo: ${dayLabel(o.due, true)}.${o.publish ? ` A publicação é ${dayLabel(o.publish, true)}.` : ''}` : '',
    o.aviso ? `${o.reminder ? '' : `${o.aviso.title} `}${o.aviso.text}` : '',
    '', `${o.format} “${o.title}” · versão ${o.version}`,
    o.ask ? `${askWho} pediu: “${o.ask}”` : '',
    o.obs ? `Observação${o.obsBy ? ` da ${firstName(o.obsBy)}` : ''}: ${o.obs}` : '',
    o.prevNote ? `${o.prevName ?? ''}: ${o.prevNote}` : '',
    o.backNote ? `Recado da revisão: ${o.backNote}` : '',
    o.ask && !o.internalBy ? '\nNão entendeu o que o cliente pediu? Em Minhas demandas, clique em “Gerar print para o cliente” e pergunte direto para ele.' : '',
    '', `Abrir minhas demandas: ${o.url}`,
  ].filter((l, k, a) => l !== '' || a[k - 1] !== '').join('\n');
  return { subject, html, text };
}
