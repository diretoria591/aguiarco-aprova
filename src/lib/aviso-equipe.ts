import 'server-only';
import { createAdminClient } from './supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { tagDemandaNova } from './email-politica';
import { noExpediente } from './expediente';
import { enviarWhatsapp, whatsappEmTeste, whatsappLigado } from './whatsapp';
import { firstName } from './format';

/*
 * Um e-mail por dia (pedido da Kim: a equipe estava banalizando o e-mail).
 * Quando o WhatsApp está ligado e a pessoa tem número cadastrado, nenhum aviso sai por e-mail na hora:
 *  - ajuste pedido (a entrega voltou) → WhatsApp na hora
 *  - mensagens sem resposta há 2h → WhatsApp na hora
 *  - o resto (vídeo pronto, para conferir, números, ranking, feedback, reunião…) → entra no resumo do dia
 * Demanda urgente já vai pelo WhatsApp em avisarUrgente; se não for, continua no e-mail.
 * Sem WhatsApp (desligado, em teste ou sem número), só o imediato (ajuste, mensagens) continua por e-mail; o resto vai para o resumo.
 */

const AJUSTE = new Set(['AJUSTE NA TAREFA', 'AJUSTE NO PERFIL', 'AJUSTE NA ARTE', 'AJUSTE PEDIDO', 'AJUSTE NA ALTERAÇÃO']);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://aguiarco-aprova.vercel.app').replace(/\/$/, '');
/** Variável de modelo da Meta: uma linha só, sem espaços em sequência, com limite de tamanho. */
const umaLinha = (s: string, max = 300) => {
  const t = s.replace(/[\r\n\t]+/g, ' · ').replace(/\s{2,}/g, ' ').replace(/^[\s·]+|[\s·]+$/g, '').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

export type AvisoEquipe = { tag: string; subject: string; lead: string; extra?: string; path: string; key: string };

/** true: o aviso foi pelo WhatsApp ou ficou para o resumo do dia (não manda e-mail agora). */
export async function desviarDoEmail(profileId: string | null, o: AvisoEquipe): Promise<boolean> {
  if (!profileId || o.tag === 'RESUMO DO DIA') return false;
  // demanda nova urgente que não saiu pelo WhatsApp: o e-mail é a garantia
  if (tagDemandaNova(o.tag)) return false;
  const admin = createAdminClient();
  if (!admin) return false;
  const imediato = AJUSTE.has(o.tag) || o.tag === 'MENSAGENS SEM RESPOSTA';
  // sem WhatsApp: o que é imediato continua por e-mail; o resto já vai para o resumo do dia
  if (!whatsappLigado() || whatsappEmTeste()) {
    if (imediato) return false;
    const { error } = await admin.from('avisos_resumo').insert({ profile_id: profileId, tag: o.tag, assunto: o.subject, texto: o.lead, path: o.path });
    return !error;
  }
  const { data } = await admin.from('profiles').select('id, name, nickname, whatsapp, delivery_days, delivery_hours').eq('id', profileId).maybeSingle();
  const p = data as { id: string; name: string; nickname: string | null; whatsapp: string | null; delivery_days: number[] | null; delivery_hours: string | null } | null;
  if (!p?.whatsapp && imediato) return false;
  if (!p?.whatsapp) {
    const { error } = await admin.from('avisos_resumo').insert({ profile_id: profileId, tag: o.tag, assunto: o.subject, texto: o.lead, path: o.path });
    return !error;
  }
  const nome = firstName(p.nickname || p.name);
  const link = `${site()}${o.path}`;
  const adiar = !noExpediente(p);

  if (AJUSTE.has(o.tag)) {
    const recado = umaLinha((o.extra ?? '').replace(/^Recado:\s*/i, '')) || 'sem recado, veja no Aprova';
    const r = await enviarWhatsapp(admin, {
      chave: `ajuste:${profileId}:${o.key}`, tipo: 'ajuste_pedido', modelo: 'ajuste_pedido', para: p.whatsapp, profileId,
      params: [nome, umaLinha(o.lead, 400), recado, link], adiar,
    });
    return !/falhou|sem número/.test(r);
  }
  if (o.tag === 'MENSAGENS SEM RESPOSTA') {
    const r = await enviarWhatsapp(admin, {
      chave: `msgs:${profileId}:${o.key}`, tipo: 'mensagens_sem_resposta', modelo: 'mensagens_sem_resposta', para: p.whatsapp, profileId,
      params: [nome, umaLinha(o.extra || o.subject, 600), link], adiar,
    });
    return !/falhou|sem número/.test(r);
  }
  const { error } = await admin.from('avisos_resumo').insert({ profile_id: profileId, tag: o.tag, assunto: o.subject, texto: o.lead, path: o.path });
  return !error;
}

/** Lembrete do repost (30 min antes do fim do expediente) pelo WhatsApp, com o botão "Já repostei". true: saiu pelo WhatsApp. */
export async function lembreteRepostWhatsapp(supabase: SupabaseClient, profileId: string, tarefaId: string, clientIds: string[]): Promise<boolean> {
  if (!whatsappLigado() || whatsappEmTeste()) return false;
  const { data } = await supabase.from('profiles').select('name, nickname, whatsapp').eq('id', profileId).maybeSingle();
  const p = data as { name: string; nickname: string | null; whatsapp: string | null } | null;
  if (!p?.whatsapp) return false;
  const { data: cs } = clientIds.length ? await supabase.from('clients').select('name').in('id', clientIds) : { data: [] };
  const nomes = ((cs ?? []) as { name: string }[]).map((c) => c.name);
  const clientes = !nomes.length ? 'todos os clientes da sua rotina' : nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  const r = await enviarWhatsapp(supabase, {
    chave: `repost:${tarefaId}`, tipo: 'lembrete_repost', modelo: 'lembrete_repost', para: p.whatsapp, profileId,
    params: [firstName(p.nickname || p.name), umaLinha(clientes, 400), `${site()}/dashboard/demandas?aba=fazer&abrir=tarefa:${tarefaId}`],
    payloads: [`repost:feito:${tarefaId}`],
  });
  return !/falhou|sem número/.test(r);
}
