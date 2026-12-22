/** Recesso da equipe: a equipe para em `inicio` e volta em `volta` (clientes no dia seguinte). */
export const RECESSO = { inicio: '2027-01-01', volta: '2027-01-11' } as const;

/** Demanda que precisa sair antes do recesso: o aviso verde vira um "bora fechar e entrar em recesso". */
export const antesDoRecesso = (due: string | null | undefined, today: string) =>
  today < RECESSO.inicio && !!due && due < RECESSO.inicio;
