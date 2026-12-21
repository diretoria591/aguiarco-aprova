import 'server-only';
import { createAdminClient } from './supabase/server';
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
 * Sem WhatsApp (desligado, em teste ou sem número), tudo continua por e-mail como antes.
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
  if (!profileId || !whatsappLigado() || whatsappEmTeste()) return false;
  if (o.tag === 'RESUMO DO DIA') return false;
  // demanda nova urgente que não saiu pelo WhatsApp: o e-mail é a garantia
  if (tagDemandaNova(o.tag)) return false;
  const admin = createAdminClient();
  if (!admin) return false;
  const { data } = await admin.from('profiles').select('id, name, nickname, whatsapp, delivery_days, delivery_hours').eq('id', profileId).maybeSingle();
  const p = data as { id: string; name: string; nickname: string | null; whatsapp: string | null; delivery_days: number[] | null; delivery_hours: string | null } | null;
  if (!p?.whatsapp) return false;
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
