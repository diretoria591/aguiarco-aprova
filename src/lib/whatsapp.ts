import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MODELOS, type ModeloKey } from './whatsapp-modelos';
import { todayYMD } from './format';

/*
 * Envio pelo WhatsApp do Aprova (API oficial da Meta, "Cloud API").
 * Variáveis na Vercel:
 *   WHATSAPP_TOKEN        token permanente do usuário do sistema (Meta Business)
 *   WHATSAPP_PHONE_ID     ID do número de telefone do Aprova
 *   WHATSAPP_ATIVO=1      liga os envios de verdade
 *   WHATSAPP_TESTE_PARA   (opcional) modo teste: TODAS as mensagens vão só para este número
 * Sem WHATSAPP_ATIVO e sem WHATSAPP_TESTE_PARA, nada sai (e nada é marcado como enviado).
 */

const API = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v21.0'}`;

export function whatsappLigado() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && (process.env.WHATSAPP_ATIVO === '1' || process.env.WHATSAPP_TESTE_PARA));
}
/**
 * Mensagens para clientes (conteúdo para aprovar, lembrete, confirmação de reunião): ligam sozinhas em
 * 12/01/2027 (pedido da Kim), no mesmo dia da boas-vindas do Gui. Antes disso, só com WHATSAPP_CLIENTES=1 na Vercel.
 */
export const CLIENTES_DESDE = '2027-01-12';
export const whatsappClientes = () => process.env.WHATSAPP_CLIENTES === '1' || todayYMD() >= CLIENTES_DESDE;
const modoTeste = () => (process.env.WHATSAPP_TESTE_PARA ?? '').trim();
/** Em teste as mensagens vão para o número de teste: os e-mails continuam saindo. */
export const whatsappEmTeste = () => !!modoTeste();

/** Número no formato da API (só dígitos, com 55). "(11) 94665-9589" → "5511946659589". null se não parece telefone. */
export function numeroWa(raw: string | null | undefined): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (!d) return null;
  d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!/^55\d{10,11}$/.test(d) && !(d.length >= 11 && d.length <= 15)) return null;
  return d;
}

/** Mesmo telefone? Compara DDD + últimos 8 dígitos (o WhatsApp às vezes manda sem o 9 da frente). */
export function mesmoNumero(a: string | null | undefined, b: string | null | undefined) {
  const x = numeroWa(a), y = numeroWa(b);
  if (!x || !y) return false;
  const k = (n: string) => (n.startsWith('55') ? `${n.slice(2, 4)}${n.slice(-8)}` : n.slice(-10));
  return k(x) === k(y);
}

/** Texto de variável aceito pela Meta: sem quebra de linha, sem tab, sem 4+ espaços, até 900 caracteres. */
const limpa = (s: string) => String(s ?? '').replace(/[\r\n\t]+/g, ' · ').replace(/ {4,}/g, '   ').trim().slice(0, 900) || '-';

export async function enviarModeloRaw(para: string, modelo: ModeloKey, params: string[], payloads: string[] = []) {
  const r = await fetch(`${API()}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: para, type: 'template',
      template: {
        name: MODELOS[modelo].nome, language: { code: 'pt_BR' },
        components: [
          { type: 'body', parameters: params.map((t) => ({ type: 'text', text: limpa(t) })) },
          // botão de resposta rápida: o clique volta para o webhook com este payload
          ...payloads.map((payload, i) => ({ type: 'button', sub_type: 'quick_reply', index: String(i), parameters: [{ type: 'payload', payload }] })),
        ],
      },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${j?.error?.error_user_msg || j?.error?.message || 'erro'}`.slice(0, 500));
  return (j?.messages?.[0]?.id as string | undefined) ?? null;
}

/** Texto livre: só vale como resposta, dentro de 24h depois de a pessoa mandar mensagem (sem modelo). */
export async function enviarTextoRaw(para: string, texto: string) {
  const r = await fetch(`${API()}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'text', text: { body: texto, preview_url: true } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${j?.error?.error_user_msg || j?.error?.message || 'erro'}`.slice(0, 500));
}

/** Número de atendimento da agência (o WhatsApp de verdade), para a resposta automática. */
export const ATENDIMENTO = () => numeroWa(process.env.WHATSAPP_ATENDIMENTO || '11939258066') ?? '5511939258066';

export function respostaAutomatica() {
  const n = ATENDIMENTO();
  const bonito = n.length === 13 ? `(${n.slice(2, 4)}) ${n.slice(4, 9)}-${n.slice(9)}` : `+${n}`;
  return `Oi! 🤍 Este número é só para os avisos automáticos da Aguiar&Co e não recebe mensagens.\n\nPara falar com a gente, chame no nosso WhatsApp oficial ${bonito}: https://wa.me/${n}\n\nAtendimento de segunda a sexta (horário de Brasília):\n• Clientes da Europa: das 12h às 18h\n• Clientes do Brasil: das 9h às 18h`;
}

export type Envio = {
  /** única: a mesma chave nunca sai duas vezes (ex.: "alteracoes:<pessoa>:2026-12-21") */
  chave: string;
  tipo: string;
  modelo: ModeloKey;
  para: string | null | undefined;
  params: string[];
  clientId?: string | null;
  profileId?: string | null;
  /** payload de cada botão de resposta rápida do modelo */
  payloads?: string[];
  /** fora do expediente de quem recebe: guarda (status "adiado") para sair depois (enviarGuardado) */
  adiar?: boolean;
};

/*
 * Fila da equipe (pedido da Kim): ninguém recebe tudo de uma vez. Cada pessoa recebe no máximo
 * 1 mensagem a cada 2 horas, e o resto espera na fila (status "adiado") e vai saindo ao longo do dia
 * (enviarAdiados, na rotina de 10 em 10 minutos). Saem na hora só o que não pode esperar.
 */
export const INTERVALO_EQUIPE_MS = 2 * 3600e3;
/** Saem na hora, sem fila: demanda urgente, ajuste pedido e a mensagem de cliente repassada para a Kim. */
export const IMEDIATOS = new Set(['demanda_urgente', 'ajuste_pedido', 'resposta', 'reuniao', 'entregas_resumo']);
/** Avisos que só valem no dia: se a fila não conseguir mandar em 10 horas, perdem o sentido e não saem. */
export const SO_NO_DIA = new Set(['lembrete_repost', 'lembrete_ponto', 'nao_agendado', 'radar_parado', 'revisar_entregas', 'alteracoes_dia', 'tarefa_projeto', 'email_sem_resposta', 'demanda_cliente_fuso', 'lembrete_fixo', 'prioridade_cliente', 'espera_cobrar', 'reuniao']);

/** Quando a última mensagem saiu para esta pessoa (null: nada nas últimas 2 horas). */
export async function ultimaParaPessoa(admin: SupabaseClient, profileId: string): Promise<number | null> {
  const desde = new Date(Date.now() - INTERVALO_EQUIPE_MS).toISOString();
  const { data } = await admin.from('whatsapp_envios').select('enviado_em').eq('profile_id', profileId)
    .gte('enviado_em', desde).order('enviado_em', { ascending: false }).limit(1);
  const t = (data as { enviado_em: string }[] | null)?.[0]?.enviado_em;
  return t ? Date.parse(t) : null;
}
const vaiParaFila = async (admin: SupabaseClient, e: Envio) =>
  !!e.profileId && !IMEDIATOS.has(e.tipo) && (await ultimaParaPessoa(admin, e.profileId)) !== null;

/**
 * Envia um modelo. Marca a chave antes de enviar (com a rotina rodando a cada 10 min, nunca sai repetido).
 * Nunca lança erro: devolve o que aconteceu, para quem chamou seguir com os outros.
 */
export async function enviarWhatsapp(admin: SupabaseClient, e: Envio): Promise<string> {
  if (!whatsappLigado()) return `${e.chave}: WhatsApp desligado`;
  const teste = modoTeste();
  const destino = numeroWa(teste || e.para);
  if (!destino) return `${e.chave}: sem número`;
  const chave = teste ? `teste:${e.chave}` : e.chave;
  // já recebeu algo nas últimas 2 horas: espera na fila
  const fila = !e.adiar && (await vaiParaFila(admin, e).catch(() => false));
  const { data: claim } = await admin.from('whatsapp_envios').insert({
    chave, tipo: e.tipo, modelo: MODELOS[e.modelo].nome, para: destino, parametros: e.params,
    client_id: e.clientId ?? null, profile_id: e.profileId ?? null, status: e.adiar || fila ? 'adiado' : 'enviando',
    modelo_key: e.modelo, payloads: e.payloads ?? [],
  }).select('id').maybeSingle();
  if (!claim) return `${e.chave}: já enviado`;
  if (e.adiar) return `${e.chave}: guardado para o expediente`;
  if (fila) return `${e.chave}: na fila (sai até 2 horas depois da última)`;
  try {
    const waId = await enviarModeloRaw(destino, e.modelo, e.params, e.payloads);
    await admin.from('whatsapp_envios').update({ status: teste ? 'teste' : 'enviado', wa_id: waId, enviado_em: new Date().toISOString() }).eq('id', claim.id);
    return `${e.chave}: ${teste ? 'enviado (teste)' : 'enviado'}`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await admin.from('whatsapp_envios').update({ status: 'falhou', erro: msg }).eq('id', claim.id);
    return `${e.chave}: falhou (${msg})`;
  }
}

/** Envia um aviso que ficou guardado (status "adiado") porque chegou fora do expediente. */
export async function enviarGuardado(admin: SupabaseClient, id: string): Promise<string> {
  const { data } = await admin.from('whatsapp_envios').update({ status: 'enviando' }).eq('id', id).eq('status', 'adiado')
    .select('chave, para, parametros, modelo_key, payloads').maybeSingle();
  if (!data) return `${id}: já saiu`;
  const r = data as { chave: string; para: string; parametros: string[]; modelo_key: ModeloKey | null; payloads: string[] | null };
  if (!r.modelo_key || !(r.modelo_key in MODELOS)) {
    await admin.from('whatsapp_envios').update({ status: 'falhou', erro: 'modelo desconhecido' }).eq('id', id);
    return `${r.chave}: falhou (modelo desconhecido)`;
  }
  const teste = modoTeste();
  try {
    const waId = await enviarModeloRaw(r.para, r.modelo_key, r.parametros, r.payloads ?? []);
    await admin.from('whatsapp_envios').update({ status: teste ? 'teste' : 'enviado', wa_id: waId, enviado_em: new Date().toISOString() }).eq('id', id);
    return `${r.chave}: enviado (guardado)`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await admin.from('whatsapp_envios').update({ status: 'falhou', erro: msg }).eq('id', id);
    return `${r.chave}: falhou (${msg})`;
  }
}
