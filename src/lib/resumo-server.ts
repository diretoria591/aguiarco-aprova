import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { nowHM, todayYMD } from './format';
import { diaSemana, diasUteis } from './rotinas';
import { loadBatePapo, loadEquipeAbertas, loadParaResponder, textoOrganizacao } from './demandas-server';
import { teamMail } from './team-mail';
import { MULTA_TXT, sujeitoMulta } from './recesso';
import { jaMandouHoje } from './email-fila';
import type { DemandaRow } from './demandas';

type Prof = { id: string; name: string; nickname: string | null; email: string | null; delivery_days: number[] | null; delivery_hours: string | null };

/** Começo do expediente: "13h às 19h" → 13:00. Sem horário cadastrado: 09:00. */
export function inicioExpediente(h: string | null | undefined) {
  const m = /(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i.exec(h ?? '');
  if (!m) return '09:00';
  return `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`;
}
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const linha = (r: DemandaRow) => `• ${r.due && sujeitoMulta(r.due, todayYMD()) ? `${MULTA_TXT} · ` : ''}${r.title}${r.cliente && !r.title.startsWith(r.cliente) ? ` · ${r.cliente}` : ''} · ${r.tipo}${r.due ? ` · prazo ${dm(r.due)}` : ''}`;

/**
 * Resumo do dia: um e-mail por pessoa, no começo do expediente dela (nos dias em que trabalha), com
 * o que está atrasado, o que vence hoje, o que chegou desde o último resumo, os próximos prazos e as mensagens sem resposta.
 * Substitui os e-mails soltos de demanda nova e de rotina (ver email-politica).
 */
export async function enviarResumos(supabase: SupabaseClient) {
  const hoje = todayYMD(), hm = nowHM(), dow = diaSemana(hoje);
  if (dow > 5) return [];
  const { data: ps } = await supabase.from('profiles').select('id, name, nickname, email, delivery_days, delivery_hours').not('email', 'is', null);
  const pessoas = ((ps ?? []) as Prof[]).filter((p) => p.email && (p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]).includes(dow) && hm >= inicioExpediente(p.delivery_hours));
  if (!pessoas.length) return [];
  const { data: ja } = await supabase.from('resumo_envios').select('profile_id').eq('dia', hoje).in('profile_id', pessoas.map((p) => p.id));
  const feitos = new Set((ja ?? []).map((r) => r.profile_id as string));
  const falta = pessoas.filter((p) => !feitos.has(p.id));
  if (!falta.length) return [];

  const { rows } = await loadEquipeAbertas(supabase, hoje);
  const breve = diasUteis(hoje, 2);
  const out: string[] = [];
  for (const p of falta) {
    // marca antes de enviar: com o sync rodando a cada 10 min, nunca sai dois no mesmo dia
    const { data: claim } = await supabase.from('resumo_envios').insert({ profile_id: p.id, dia: hoje }).select('profile_id').maybeSingle();
    if (!claim) continue;
    const { data: ant } = await supabase.from('resumo_envios').select('enviado_em').eq('profile_id', p.id).lt('dia', hoje).order('dia', { ascending: false }).limit(1).maybeSingle();
    const desde = (ant as { enviado_em: string } | null)?.enviado_em ?? new Date(Date.now() - 24 * 3600e3).toISOString();

    const minhas = rows.filter((r) => r.estado === 'aberta' && (r.paraIds ?? []).includes(p.id));
    const atrasadas = minhas.filter((r) => r.due && r.due < hoje);
    const deHoje = minhas.filter((r) => r.due === hoje);
    const ja = new Set([...atrasadas, ...deHoje]);
    const novas = minhas.filter((r) => !ja.has(r) && r.criado >= desde);
    const proximas = minhas.filter((r) => !ja.has(r) && !novas.includes(r) && r.due && r.due <= breve);
    const conversas = await loadBatePapo(supabase, p.id).catch(() => []);
    const msgs = await loadParaResponder(supabase, p.id, conversas).catch(() => []);
    // avisos que antes iam soltos por e-mail (um e-mail por dia: ver aviso-equipe)
    const { data: av } = await supabase.from('avisos_resumo').select('id, assunto, texto').eq('profile_id', p.id).is('incluido_em', null).order('created_at').limit(40);
    const avisos = (av ?? []) as { id: string; assunto: string; texto: string }[];
    if (avisos.length) await supabase.from('avisos_resumo').update({ incluido_em: new Date().toISOString() }).in('id', avisos.map((a) => a.id));
    const total = atrasadas.length + deHoje.length + novas.length + proximas.length + msgs.length + avisos.length;
    await supabase.from('resumo_envios').update({ itens: total }).eq('profile_id', p.id).eq('dia', hoje);
    if (!total) { out.push(`${p.name}: nada`); continue; }

    const bloco = (titulo: string, xs: string[]) => (xs.length ? [`**${titulo}**`, ...xs.slice(0, 12), ...(xs.length > 12 ? [`… e mais ${xs.length - 12}`] : []), ''] : []);
    const extra = [
      ...bloco(`🔴 Atrasadas (${atrasadas.length})`, atrasadas.map(linha)),
      ...bloco(`🟠 Para hoje (${deHoje.length})`, deHoje.map(linha)),
      ...bloco(`🆕 Chegaram desde o último resumo (${novas.length})`, novas.map(linha)),
      ...bloco(`📅 Próximos prazos (${proximas.length})`, proximas.map(linha)),
      ...bloco(`🔔 Avisos desde o último resumo (${avisos.length})`, avisos.map((a) => `• ${a.assunto}`)),
      ...bloco(`💬 Mensagens esperando a sua resposta (${msgs.length})`, msgs.map((m) => `• ${m.autor} · ${m.titulo}: “${m.texto}”`)),
    ].join('\n').trim();
    const partes = [
      atrasadas.length ? `${atrasadas.length} atrasada${atrasadas.length > 1 ? 's' : ''}` : '',
      deHoje.length ? `${deHoje.length} para hoje` : '',
      novas.length ? `${novas.length} nova${novas.length > 1 ? 's' : ''}` : '',
      msgs.length ? `${msgs.length} mensage${msgs.length > 1 ? 'ns' : 'm'}` : '',
    ].filter(Boolean);
    // atrasou: lembrete cordial de quanto tem para entregar hoje (as de hoje + as atrasadas)
    const org = textoOrganizacao({ hoje: deHoje.length, atrasadas: atrasadas.length });
    const warn = await teamMail(supabase, p.id, {
      tag: 'RESUMO DO DIA', subject: `Seu dia no Aprova · ${dm(hoje)}${partes.length ? ` · ${partes.join(', ')}` : ''}`,
      lead: org ? `${org.titulo} ${org.dica}` : 'Bom dia! Este é o seu resumo de hoje. Tudo o que é seu no Aprova, num e-mail só. Comece pelo que vence hoje.',
      extra, button: 'Abrir o meu quadro', path: '/dashboard/demandas',
      foot: 'Você recebe este resumo uma vez por dia, no começo do expediente. O que é urgente ou pede ajuste chega pelo WhatsApp do Aprova.',
      key: `resumo-${p.id}-${hoje}`,
    });
    out.push(`${p.name}: ${total}${warn ? ` (${warn})` : ''}`);
  }
  return out;
}

/** Mensagem na demanda sem resposta há mais de 2 horas: um lembrete por pessoa (cada mensagem lembra uma vez só). */
export async function lembrarMensagens(supabase: SupabaseClient) {
  const hoje = todayYMD(), hm = nowHM();
  if (diaSemana(hoje) > 5 || hm < '08:00' || hm > '20:00') return [];
  const ate = new Date(Date.now() - 2 * 3600e3).toISOString();
  const de = new Date(Date.now() - 3 * 86400e3).toISOString();
  const { data } = await supabase.from('demanda_comentarios').select('id, author_id, creator_id, assignee_ids, to_creator, read_by')
    .is('lembrete_em', null).gte('created_at', de).lte('created_at', ate).limit(300);
  type C = { id: string; author_id: string | null; creator_id: string | null; assignee_ids: string[] | null; to_creator: boolean; read_by: string[] | null };
  const cs = (data ?? []) as C[];
  if (!cs.length) return [];
  const quem = new Set<string>();
  for (const c of cs) {
    const para = (c.to_creator ? [c.creator_id] : c.assignee_ids ?? []).filter((x): x is string => !!x && x !== c.author_id);
    for (const pid of para) if (!(c.read_by ?? []).includes(pid)) quem.add(pid);
  }
  // marca todas como lembradas (mesmo as já lidas): cada mensagem gera no máximo um lembrete
  await supabase.from('demanda_comentarios').update({ lembrete_em: new Date().toISOString() }).in('id', cs.map((c) => c.id));
  const out: string[] = [];
  for (const pid of quem) {
    // no máximo um lembrete por pessoa por dia (o resto aparece no aviso vermelho do Aprova e no resumo de amanhã)
    if (await jaMandouHoje(supabase, pid, 'MENSAGENS SEM RESPOSTA').catch(() => false)) continue;
    const conversas = (await loadBatePapo(supabase, pid).catch(() => [])).filter((c) => c.novas > 0);
    if (!conversas.length) continue;
    const n = conversas.reduce((s, c) => s + c.novas, 0);
    await teamMail(supabase, pid, {
      tag: 'MENSAGENS SEM RESPOSTA', urgente: true,
      subject: `🚨 ${n === 1 ? '1 mensagem esperando' : `${n} mensagens esperando`} a sua resposta no Aprova`,
      lead: 'Tem mensagem nas suas demandas esperando resposta há mais de 2 horas. Responda pelo bate-papo da própria demanda.',
      extra: conversas.slice(0, 10).map((c) => `• ${c.autor} · ${c.titulo}: “${c.texto}”`).join('\n'),
      button: 'Abrir as mensagens', path: '/dashboard', foot: 'O aviso vermelho no topo do Aprova mostra todas as mensagens esperando resposta.',
      key: `msgs-${pid}-${Date.now()}`,
    }).catch(() => null);
    out.push(`${pid}: ${n}`);
  }
  return out;
}
