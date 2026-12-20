import { todayYMD } from './format';
import { diasUteis } from './rotinas';

/**
 * Política dos e-mails da equipe: menos e-mails, mais importantes.
 * - O que é rotina ou demanda sem pressa NÃO sai na hora: entra no resumo do dia (um e-mail no começo do expediente).
 * - Sai na hora (com 🚨 no assunto): demanda urgente ou com prazo até o próximo dia útil.
 * - Ajustes pedidos (a demanda voltou) e avisos que não são de demanda (ranking, números, semana cheia…) continuam na hora.
 * - Mensagens nas demandas: só por e-mail se ficarem mais de 2 horas sem resposta (lembrete).
 */
const NO_RESUMO = new Set([
  // demandas novas / editadas
  'TAREFA NOVA', 'DEMANDA PARA VOCÊ', 'DEMANDA EDITADA', 'ARTE PARA CRIAR', 'ALTERAÇÃO NO PERFIL', 'PLANEJAMENTO ESTRATÉGICO',
  'LEGENDA E CAPA', 'SAZONAIS PARA EDITAR', 'DEMANDAS DO MÊS', 'COMPLETAR POSTS', 'ALTERAÇÃO',
  // rotinas (sempre no resumo, nunca na hora)
  'TIKTOK', 'COMENTÁRIOS', 'CONTEÚDOS SAZONAIS', 'VÍDEOS NO DRIVE', 'REVISÃO DOS PERFIS', 'MATERIAL DA SEMANA', 'DESTAQUES',
  // mensagens: viram lembrete depois de 2 horas sem resposta
  'MENSAGEM NA DEMANDA',
]);
const ROTINA = new Set(['TIKTOK', 'COMENTÁRIOS', 'CONTEÚDOS SAZONAIS', 'VÍDEOS NO DRIVE', 'REVISÃO DOS PERFIS', 'MATERIAL DA SEMANA', 'DESTAQUES', 'MENSAGEM NA DEMANDA']);
const URGENTE_RE = /urgent|prioridade|🚨/i;

/** Textos que pedem roteiro/legenda: a tag varia ("ROTEIROS PARA ESCREVER", "LEGENDAS PARA ESCREVER"…). */
export const tagDemandaNova = (tag: string) => NO_RESUMO.has(tag) || / PARA ESCREVER$/.test(tag);

export type Gate = { tag: string; subject: string; due?: string | null; urgente?: boolean };

/** É urgente: marcada como urgente/prioridade ou com prazo até o próximo dia útil (ou já vencido). */
export function ehUrgente(o: Gate, hoje = todayYMD()) {
  if (ROTINA.has(o.tag)) return false;
  if (o.urgente || URGENTE_RE.test(o.subject)) return true;
  return !!o.due && o.due <= diasUteis(hoje, 1);
}

/** true: não manda agora (vai no resumo do dia ou no lembrete das mensagens). */
export function vaiParaResumo(o: Gate, hoje = todayYMD()) {
  return tagDemandaNova(o.tag) && !ehUrgente(o, hoje);
}

/** Assunto dos que saem na hora por serem urgentes: começa com 🚨. */
export function assuntoUrgente(o: Gate, hoje = todayYMD()) {
  return tagDemandaNova(o.tag) && ehUrgente(o, hoje) && !o.subject.startsWith('🚨') ? `🚨 ${o.subject}` : o.subject;
}
