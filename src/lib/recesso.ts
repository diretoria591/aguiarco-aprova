/** Recesso da equipe: a equipe para em `inicio` e volta em `volta` (clientes no dia seguinte). */
export const RECESSO = { inicio: '2027-01-01', volta: '2027-01-11' } as const;

/** Demanda que precisa sair antes do recesso: o aviso verde vira um "bora fechar e entrar em recesso". */
export const antesDoRecesso = (due: string | null | undefined, today: string) =>
  today < RECESSO.inicio && !!due && due < RECESSO.inicio;

/** Dias corridos de atraso (0 se não venceu). */
export const diasAtraso = (due: string | null | undefined, today: string) =>
  due && due < today ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86400e3) : 0;

/** Clientes com plantão de atendimento no recesso (ex.: Suzane Bressan): não veem o aviso de agendamento no recesso. */
export const PLANTAO_RECESSO = new Set(['9c1440ad-9b3b-45fc-b2f3-7a6eb92b4088', '1a322c92-51bc-4a37-8616-fb49dcaf22fb']); // Suzane Bressan e Lipedema Pro

/** Dias úteis de atraso (seg a sex, sem contar o recesso). 0 se não venceu. */
export function diasUteisAtraso(due: string | null | undefined, today: string): number {
  if (!due || due >= today) return 0;
  let n = 0;
  for (let t = Date.parse(`${due}T12:00:00Z`) + 86400e3, fim = Date.parse(`${today}T12:00:00Z`); t <= fim; t += 86400e3) {
    const d = new Date(t); const ymd = d.toISOString().slice(0, 10); const w = d.getUTCDay();
    if (w !== 0 && w !== 6 && !(ymd >= RECESSO.inicio && ymd < RECESSO.volta)) n++;
  }
  return n;
}

/** Pedido da Kim: demanda aberta com 4 dias úteis ou mais de atraso ganha a faixa "ESTAMOS SUJEITOS A MULTA". */
export const MULTA_DIAS_UTEIS = 4;
export const MULTA_TXT = '🔴 ESTAMOS SUJEITOS A MULTA';
export const sujeitoMulta = (due: string | null | undefined, today: string) => diasUteisAtraso(due, today) >= MULTA_DIAS_UTEIS;
