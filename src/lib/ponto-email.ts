import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, fmtDay, monthLabel } from './format';
import { allowedSections } from './sections';
import { fmtHora, fmtMin, resumoMes, type PontoRegistro, type ResumoMes } from './ponto';
import { sendResendEmail } from './ideias-email';
import type { TeamRole } from './types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

type Prof = { id: string; name: string | null; email: string | null; role: TeamRole | null; owner: boolean | null; sections: string[] | null };

/** Resumo do ponto de um mês fechado, por pessoa (o e-mail do dia 1 para a dona). */
export async function buildPontoMail(supabase: SupabaseClient, month: string, siteUrl: string) {
  const [profsRes, rowsRes] = await Promise.all([
    supabase.from('profiles').select('id, name, email, role, owner, sections').order('name'),
    supabase.from('ponto_registros').select('id, profile_id, tipo, at, dia, ajustado')
      .gte('dia', `${month}-01`).lt('dia', `${addMonths(month, 1)}-01`).order('at'),
  ]);
  if (profsRes.error) throw new Error(profsRes.error.message);
  if (rowsRes.error) throw new Error(rowsRes.error.message);
  const profs = (profsRes.data ?? []) as Prof[];
  const rows = (rowsRes.data ?? []) as PontoRegistro[];
  const people = profs.filter((p) => (!p.owner && allowedSections({ owner: false, sections: p.sections, role: p.role ?? 'team' }).includes('ponto'))
    || rows.some((r) => r.profile_id === p.id));
  // mês fechado: todos os dias contam (o "hoje" fica depois do fim do mês)
  const fim = `${addMonths(month, 1)}-01`;
  const lista = people.map((p) => ({ name: p.name || 'Sem nome', r: resumoMes(rows.filter((x) => x.profile_id === p.id), fim) }));
  const to = profs.filter((p) => p.owner && p.email).map((p) => p.email!);

  const label = monthLabel(month);
  const link = `${siteUrl.replace(/\/$/, '')}/dashboard/ponto?mes=${month}`;
  const subject = `Ponto de ${label}: ${lista.map((x) => `${x.name.split(/\s+/)[0]} ${fmtMin(x.r.total)}`).join(' · ') || 'ninguém bateu ponto'}`;

  const linha = (l: string, v: string) =>
    `<tr><td style="padding:5px 0;border-top:1px solid #F0EDEA;color:#8C8781;font-size:14px">${l}</td><td align="right" style="padding:5px 0;border-top:1px solid #F0EDEA;font-size:14px;font-weight:600">${v}</td></tr>`;
  const bloco = ({ name, r }: { name: string; r: ResumoMes }) => `
<tr><td style="padding:16px 0 4px;border-top:1px solid #E8E4E0">
<p style="margin:0 0 6px;font-size:16px;font-weight:600">${esc(name)} <span style="float:right;font-size:20px">${fmtMin(r.total)}</span></p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${linha('Dias trabalhados', String(r.dias))}
${linha('Média por dia', r.dias ? fmtMin(r.media) : '—')}
${linha('Chegada média', r.inicioMedio != null ? fmtHora(r.inicioMedio) : '—')}
${linha('Saída média', r.fimMedio != null ? fmtHora(r.fimMedio) : '—')}
${linha('Almoço médio', r.almocoMedio != null ? fmtMin(r.almocoMedio) : '—')}
${r.maisLongo ? linha('Dia mais longo', `${fmtDay(r.maisLongo.dia)} · ${fmtMin(r.maisLongo.min)}`) : ''}
</table>
${r.incompletos.length ? `<div style="margin:10px 0 0;background:#FDE8D7;color:#C2560C;border-radius:8px;padding:8px 10px;font-size:13px"><b>${r.incompletos.length} dia${r.incompletos.length > 1 ? 's' : ''} com batida faltando:</b> ${r.incompletos.map((x) => `${fmtDay(x.dia)} (${x.falta.join(', ')})`).map(esc).join(' · ')}</div>` : ''}
</td></tr>`;

  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F6F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#ffffff;padding:20px 24px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">PONTO</span></td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">
<p style="margin:0 0 4px;font-size:12px;color:#8C8781;text-transform:uppercase;letter-spacing:1px">Resumo do ponto · ${esc(label)}</p>
<p style="margin:0 0 8px">${lista.length ? 'Horas trabalhadas no mês, por pessoa (descontado o almoço).' : 'Ninguém bateu ponto neste mês.'}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lista.map(bloco).join('')}</table>
<p style="margin:20px 0 0;font-size:12px;color:#8C8781">Dias com batida faltando não entram nas horas do trecho que ficou aberto. Dá para ajustar o horário na aba Ponto.</p>
<p style="margin:20px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#2C2C2C;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 18px;border-radius:999px">Ver o ponto no Aprova</a></p>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    `Resumo do ponto · ${label}`, '',
    ...lista.flatMap(({ name, r }) => [
      `${name}: ${fmtMin(r.total)} em ${r.dias} dia(s) · média ${r.dias ? fmtMin(r.media) : '—'}/dia`
        + ` · chegada ${r.inicioMedio != null ? fmtHora(r.inicioMedio) : '—'} · saída ${r.fimMedio != null ? fmtHora(r.fimMedio) : '—'}`
        + ` · almoço ${r.almocoMedio != null ? fmtMin(r.almocoMedio) : '—'}`,
      r.incompletos.length ? `  Batida faltando: ${r.incompletos.map((x) => `${fmtDay(x.dia)} (${x.falta.join(', ')})`).join(' · ')}` : '',
    ]),
    '', link,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');

  return { subject, html, text, to };
}

export async function sendPontoMail(mail: { subject: string; html: string; text: string; to: string[] }, month: string) {
  const to = mail.to.length ? mail.to : (process.env.FECHAMENTO_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!to.length) throw new Error('Nenhum e-mail para o resumo do ponto.');
  // o mesmo mês nunca sai duas vezes, mesmo se o agendador repetir a chamada
  await sendResendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text }, `ponto-${month}`);
}
