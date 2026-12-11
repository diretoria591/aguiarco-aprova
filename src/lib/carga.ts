/*
 * Limite de demandas por dia: cada pessoa tem um máximo de entregas no mesmo dia (perfil, aba Equipe).
 * Contam alterações, pedidos de texto, artes e planejamentos ainda abertos, pelo prazo; cada pedido vale 1,
 * menos as alterações: as do mesmo cliente no mesmo dia valem 1 (5 posts da Valéria no mesmo dia = 1 demanda).
 * Dia cheio fica bloqueado, a não ser que quem passa marque "Muito urgente".
 */
import { addDays, dayLabel } from './alteracoes';

/** max: limite de cada pessoa (null = sem limite) · dias: quantas entregas ela já tem em cada dia */
export type Carga = {
  max: Record<string, number | null>; dias: Record<string, Record<string, number>>;
  /** dias de trabalho de cada pessoa (1 = seg … 5 = sex) */
  trab?: Record<string, number[]>;
  /** para quem delegar quando a semana está cheia (nome) */
  backup?: Record<string, string | null>;
  /** clientes que já têm alteração com a pessoa em cada dia (alterações do mesmo cliente no mesmo dia contam como 1) */
  alt?: Record<string, Record<string, string[]>>;
};
export const CARGA_VAZIA: Carga = { max: {}, dias: {} };

/** Semana cheia: em média 3 ou mais entregas por dia de trabalho, ou algum dia com 4 ou mais (ou acima do limite da pessoa). */
export const SEMANA_MEDIA = 3;
export const SEMANA_PICO = 4;
const dow = (ymd: string) => ((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
/** Dias de trabalho da pessoa na semana (seg a sex) de `ymd`. */
export function diasDaSemana(ymd: string, trab: number[] = [1, 2, 3, 4, 5]) {
  const seg = addDays(ymd, 1 - dow(ymd));
  return [0, 1, 2, 3, 4].map((i) => addDays(seg, i)).filter((d) => trab.includes(dow(d)));
}
/** A semana do prazo está cheia para a pessoa? Volta o total e o período, ou null. */
export function semanaCheia(c: Carga, id: string | null | undefined, ymd: string | null | undefined) {
  if (!id || !ymd) return null;
  const dias = diasDaSemana(ymd, c.trab?.[id]?.length ? c.trab[id] : undefined);
  if (!dias.length) return null;
  const n = dias.map((d) => naDia(c, id, d));
  const total = n.reduce((a, b) => a + b, 0);
  const pico = Math.max(...n);
  const max = c.max[id];
  if (!(total / dias.length >= SEMANA_MEDIA || pico >= SEMANA_PICO || (!!max && pico > max))) return null;
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return { total, periodo: `${dm(dias[0])} a ${dm(dias[dias.length - 1])}`, porDia: n, dias, backup: c.backup?.[id] ?? null };
}

export const naDia = (c: Carga, id: string, ymd: string) => c.dias[id]?.[ymd] ?? 0;

/**
 * Carga vista por quem vai passar mais uma alteração deste cliente: nos dias em que a pessoa já tem
 * alteração dele, essa nova não soma (entra no mesmo grupo), então o dia conta um a menos.
 */
export function cargaParaAlteracao(c: Carga, clientId: string | null | undefined): Carga {
  if (!clientId || !c.alt) return c;
  const dias: Carga['dias'] = {};
  for (const [id, porDia] of Object.entries(c.dias)) {
    dias[id] = { ...porDia };
    for (const [d, cls] of Object.entries(c.alt[id] ?? {})) if (cls.includes(clientId)) dias[id][d] = Math.max(0, (dias[id][d] ?? 0) - 1);
  }
  return { ...c, dias };
}
/** O dia já está no limite da pessoa? */
export const diaCheio = (c: Carga, id: string | null | undefined, ymd: string | null | undefined) => {
  if (!id || !ymd) return false;
  const max = c.max[id];
  return !!max && naDia(c, id, ymd) >= max;
};
export const textoCheio = (who: string, c: Carga, id: string, ymd: string) =>
  `${who} já tem ${naDia(c, id, ymd)} demanda${naDia(c, id, ymd) > 1 ? 's' : ''} para ${dayLabel(ymd, true)} (limite ${c.max[id]} por dia).`;
