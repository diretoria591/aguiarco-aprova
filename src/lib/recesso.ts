/** Recesso da equipe: a equipe para em `inicio` e volta em `volta` (clientes no dia seguinte). */
export const RECESSO = { inicio: '2027-01-01', volta: '2027-01-11' } as const;

/** Demanda que precisa sair antes do recesso: o aviso verde vira um "bora fechar e entrar em recesso". */
export const antesDoRecesso = (due: string | null | undefined, today: string) =>
  today < RECESSO.inicio && !!due && due < RECESSO.inicio;

/** Dias corridos de atraso (0 se não venceu). */
export const diasAtraso = (due: string | null | undefined, today: string) =>
  due && due < today ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86400e3) : 0;

/** Clientes com plantão de atendimento no recesso (ex.: Suzane Bressan): não veem o aviso de agendamento no recesso. */
export const PLANTAO_RECESSO = new Set(['9c1440ad-9b3b-45fc-b2f3-7a6eb92b4088']);
