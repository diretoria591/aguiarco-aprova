/*
 * Limite de demandas por dia: cada pessoa tem um máximo de entregas no mesmo dia (perfil, aba Equipe).
 * Contam alterações, pedidos de texto, artes e planejamentos ainda abertos, pelo prazo; cada pedido vale 1.
 * Dia cheio fica bloqueado, a não ser que quem passa marque "Muito urgente".
 */
import { dayLabel } from './alteracoes';

/** max: limite de cada pessoa (null = sem limite) · dias: quantas entregas ela já tem em cada dia */
export type Carga = { max: Record<string, number | null>; dias: Record<string, Record<string, number>> };
export const CARGA_VAZIA: Carga = { max: {}, dias: {} };

export const naDia = (c: Carga, id: string, ymd: string) => c.dias[id]?.[ymd] ?? 0;
/** O dia já está no limite da pessoa? */
export const diaCheio = (c: Carga, id: string | null | undefined, ymd: string | null | undefined) => {
  if (!id || !ymd) return false;
  const max = c.max[id];
  return !!max && naDia(c, id, ymd) >= max;
};
export const textoCheio = (who: string, c: Carga, id: string, ymd: string) =>
  `${who} já tem ${naDia(c, id, ymd)} demanda${naDia(c, id, ymd) > 1 ? 's' : ''} para ${dayLabel(ymd, true)} (limite ${c.max[id]} por dia).`;
