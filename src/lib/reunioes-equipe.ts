/*
 * Agenda de reuniões da equipe: dias livres de cada pessoa e reuniões marcadas pelo Aprova.
 * Regras da Kim: reunião de 40 minutos; no máximo 1 reunião por dia por pessoa; só nos dias em que
 * todos os participantes marcaram que estão livres.
 */
import { addDays } from './alteracoes';
import { diaSemana } from './rotinas';

export const DURACAO_MIN = 40;

export type Pessoa = { id: string; nome: string; email: string | null };
export type ReuniaoMarcada = {
  id: string; client_id: string | null; dia: string; hora: string; duracao_min: number; participantes: string[];
  assunto: 'planejamento' | 'relatorio' | 'outro'; ref: string | null; titulo: string; status: 'marcada' | 'cancelada';
  criado_por: string | null; criado_por_nome: string; clients?: { name: string } | null;
};
/** Reunião pendente: planejamento entregue sem reunião ou relatório pronto sem reunião. */
export type Pendente = { ref: string; client_id: string; assunto: 'planejamento' | 'relatorio'; titulo: string; dono: string | null };

/** Dias úteis de amanhã até `n` dias corridos à frente. */
export function proximosDiasUteis(hoje: string, n: number) {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) { const d = addDays(hoje, i); if (diaSemana(d) <= 5) out.push(d); }
  return out;
}

/** Dias em que todos os participantes estão livres e nenhum já tem reunião. */
export function diasComuns(dias: string[], participantes: string[], livres: Record<string, string[]>, reunioes: ReuniaoMarcada[]) {
  if (!participantes.length) return [];
  const ocupado = new Set(reunioes.filter((r) => r.status === 'marcada').flatMap((r) => r.participantes.map((p) => `${p}|${r.dia}`)));
  return dias.filter((d) => participantes.every((p) => (livres[p] ?? []).includes(d) && !ocupado.has(`${p}|${d}`)));
}

const pad = (n: number) => String(n).padStart(2, '0');
/** "2027-01-20" + "14:30" + 40 → "20270120T143000/20270120T151000" (horário de Brasília, via ctz). */
export function datasGoogle(dia: string, hora: string, min = DURACAO_MIN) {
  const [h, m] = (hora || '09:00').split(':').map(Number);
  const ini = h * 60 + m, fim = ini + min;
  const d = dia.replace(/-/g, '');
  return `${d}T${pad(Math.floor(ini / 60))}${pad(ini % 60)}00/${d}T${pad(Math.floor(fim / 60) % 24)}${pad(fim % 60)}00`;
}

/** Convite no Google Agenda já preenchido: título que a "Agenda dos clientes" reconhece, 40 min e convidados. */
export function conviteGoogle(r: { cliente: string; dia: string; hora: string; assunto: string; emails: string[]; agendaId?: string | null }) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Reunião mensal · ${r.cliente}`,
    dates: datasGoogle(r.dia, r.hora),
    ctz: 'America/Sao_Paulo',
    details: `${r.assunto}. Reunião de ${DURACAO_MIN} minutos. Aguiar&Co.`,
  });
  if (r.emails.length) q.set('add', r.emails.join(','));
  if (r.agendaId) q.set('src', r.agendaId);
  return `https://calendar.google.com/calendar/render?${q}`;
}

export const assuntoLabel = (a: string) => (a === 'planejamento' ? 'Apresentação do planejamento estratégico' : a === 'relatorio' ? 'Reunião do relatório de métricas' : 'Reunião com o cliente');
