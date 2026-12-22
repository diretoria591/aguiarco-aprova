/* Quadro da equipe: tipos compartilhados (a montagem fica em quadro-server.ts). */

export type QuadroCol = 'afazer' | 'fazendo' | 'revisao' | 'feito';
export const QUADRO_COLS: { key: QuadroCol; label: string }[] = [
  { key: 'afazer', label: 'A fazer' },
  { key: 'fazendo', label: 'Fazendo' },
  { key: 'revisao', label: 'Em revisão' },
  { key: 'feito', label: 'Feito' },
];

export type QuadroCard = {
  key: string; col: QuadroCol; titulo: string; tipo: string; cliente: string;
  due: string | null; late: boolean; feitoEm: string | null;
  quem: string; quemId: string | null; pedidoPorId: string | null;
  /** demandas da rotina (relatório do mês, agendar): abrem direto nesta página */
  href?: string;
  /** "Aguardando retorno de fulana": parada esperando alguém (não conta como atraso) */
  espera?: string;
  /** calendário passando de mão em mão: quem vem depois ('cliente' = última etapa) */
  proximo?: string | null;
  /** precisa sair antes do recesso */
  recesso?: boolean;
};

/** "Feito" mostra só os últimos dias. */
export const FEITO_DIAS = 7;
