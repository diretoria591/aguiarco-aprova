import { numeroWa } from './whatsapp';

/*
 * Horário de trabalho e fuso de cada pessoa (e de cada cliente), para o WhatsApp só chegar no expediente.
 *  - Fuso: pelo DDI do WhatsApp (+351 Portugal, +34 Espanha, +31 Holanda, +44 Reino Unido); o resto, horário de Brasília.
 *  - Horário: o campo "Horário" da página Equipe (ex.: "13h às 19h"); vazio = 9h às 19h.
 *  - Dias: os dias de trabalho da página Equipe (1 = segunda … 7 = domingo).
 */

export type Expediente = { whatsapp?: string | null; delivery_days?: number[] | null; delivery_hours?: string | null };

const PADRAO: [string, string] = ['09:00', '19:00'];
const hhmm = (h: string, m?: string) => `${String(Math.min(+h, 24)).padStart(2, '0')}:${(m ?? '00').padStart(2, '0')}`;

export function fusoDoNumero(w: string | null | undefined) {
  const n = numeroWa(w) ?? '';
  if (n.startsWith('351')) return 'Europe/Lisbon';
  if (n.startsWith('34')) return 'Europe/Madrid';
  if (n.startsWith('31')) return 'Europe/Amsterdam';
  if (n.startsWith('44')) return 'Europe/London';
  return 'America/Sao_Paulo';
}

/** Data, hora e dia da semana agora num fuso. */
export function agoraEm(tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const dow = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as Record<string, number>)[p.weekday] ?? 1;
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, dow };
}

/** "13h às 19h", "9h-18h", "08:30 às 17:30" → ['13:00', '19:00']. */
export function janela(txt: string | null | undefined): [string, string] {
  const m = /(\d{1,2})(?:[h:](\d{2}))?\s*h?\s*(?:às|as|a|até|-|–)\s*(\d{1,2})(?:[h:](\d{2}))?/i.exec(txt ?? '');
  if (!m) return PADRAO;
  const ini = hhmm(m[1], m[2]), fim = hhmm(m[3], m[4]);
  return ini < fim ? [ini, fim] : PADRAO;
}

export function localDe(p: Expediente) {
  const [ini, fim] = janela(p.delivery_hours);
  return { ...agoraEm(fusoDoNumero(p.whatsapp)), ini, fim };
}

/** Está trabalhando agora (dia de trabalho e dentro do horário, no fuso dela)? */
export function noExpediente(p: Expediente) {
  const l = localDe(p);
  return (p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]).includes(l.dow) && l.hm >= l.ini && l.hm < l.fim;
}

/**
 * Já chegou a hora deste aviso para a pessoa? (ex.: "15:00" no fuso dela.) Para quem sai antes,
 * o aviso vem 1 hora antes do fim do expediente; para quem entra depois, logo que começa.
 */
export function chegouHora(p: Expediente, alvo: string) {
  if (!noExpediente(p)) return false;
  const l = localDe(p);
  const [h, m] = l.fim.split(':').map(Number);
  const umaAntes = `${String(Math.max(h - 1, 0)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const hora = alvo < umaAntes ? alvo : umaAntes;
  return l.hm >= (hora > l.ini ? hora : l.ini);
}

/** Cliente: só entre 9h e 19h no fuso dele, de segunda a sexta (a partir de "desde", se passar). */
export function horaDoCliente(whatsapp: string | null | undefined, desde = '09:00') {
  const l = agoraEm(fusoDoNumero(whatsapp));
  return l.dow <= 5 && l.hm >= desde && l.hm < '19:00';
}
