/*
 * Planejamento estratégico: Kim ou João abrem a demanda para a estrategista do cliente; ela entrega
 * (link) e apresenta ao cliente: reunião marcada ou PDF pelo WhatsApp. Aí conclui.
 */
import { monthLabel } from './format';

/** aguardando: esperando a tarefa de perguntas ao cliente ser concluída (aí vira 'fazendo' sozinho) */
export type PlanStatus = 'aguardando' | 'fazendo' | 'entregue' | 'concluido' | 'cancelado';
export type PlanApresentacao = '' | 'reuniao' | 'whatsapp';

export interface Planejamento {
  /** nome que quem pediu deu (opcional) */
  nome?: string;
  id: string;
  client_id: string;
  profile_id: string | null;
  assignee_name: string;
  ref_month: string;
  due_date: string | null;
  briefing: string;
  status: PlanStatus;
  doc_url: string;
  delivered_at: string | null;
  apresentacao: PlanApresentacao;
  meeting_date: string | null;
  whatsapp_date: string | null;
  pdf_url: string;
  pdf_path: string;
  done_at: string | null;
  done_by: string;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  clients?: { id: string; name: string; logo_url: string | null; whatsapp: string | null } | null;
}

export type Estrategista = { id: string; name: string; nickname: string; days: number[]; hours: string };

/** Coluna da tela: a fazer, apresentar ao cliente ou concluído. */
export type PlanColuna = 'fazer' | 'apresentar' | 'concluido';
export const colunaOf = (p: Pick<Planejamento, 'status'>): PlanColuna =>
  p.status === 'fazendo' || p.status === 'aguardando' ? 'fazer' : p.status === 'entregue' ? 'apresentar' : 'concluido';

/** "Planejamento de dezembro/2026" */
export const planTitle = (p: Pick<Planejamento, 'ref_month'> & { nome?: string | null }) => p.nome?.trim() || `Planejamento de ${monthLabel(p.ref_month).toLowerCase()}`;

/** Data marcada para apresentar (reunião ou WhatsApp agendado). */
export const dataApresentacao = (p: Pick<Planejamento, 'apresentacao' | 'meeting_date' | 'whatsapp_date'>) =>
  p.apresentacao === 'reuniao' ? p.meeting_date : p.apresentacao === 'whatsapp' ? p.whatsapp_date : null;

/** Precisa de ação da estrategista hoje? (a fazer, sem apresentação marcada, ou a data chegou) */
export function precisaAcao(p: Planejamento, today: string) {
  if (p.status === 'fazendo') return true;
  if (p.status !== 'entregue') return false;
  const d = dataApresentacao(p);
  return !d || d <= today;
}

/** Abre o Google Agenda com a reunião de apresentação já preenchida. */
export function agendaLink(clientName: string, p: Pick<Planejamento, 'ref_month' | 'doc_url'>) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Apresentação do planejamento estratégico · ${clientName}`,
    details: `Apresentação do ${planTitle(p).toLowerCase()}. Aguiar&Co.${p.doc_url ? `\n\nPlanejamento: ${p.doc_url}` : ''}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Mensagem pronta para mandar o PDF pelo WhatsApp. */
export function whatsappLink(phone: string | null | undefined, clientName: string, p: Pick<Planejamento, 'ref_month' | 'pdf_url'>) {
  const n = String(phone || '').replace(/\D/g, '');
  const first = clientName.trim().split(/\s+/)[0] || '';
  const msg = `Oi${first ? `, ${first}` : ''}! Segue o ${planTitle(p).toLowerCase()} que preparamos para você.${p.pdf_url ? `\n\n${p.pdf_url}` : ''}\n\nQualquer dúvida, estamos por aqui. Aguiar&Co`;
  return `https://wa.me/${n}?text=${encodeURIComponent(msg)}`;
}
