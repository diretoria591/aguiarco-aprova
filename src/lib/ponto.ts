/* Ponto: batidas do dia (início, almoço, volta, fim) e as horas trabalhadas. */

export type PontoTipo = 'entrada' | 'almoco_saida' | 'almoco_volta' | 'saida';
export type PontoRegistro = { id: string; profile_id: string; tipo: PontoTipo; at: string; dia: string; ajustado: boolean };

export const PONTO_TIPOS: { tipo: PontoTipo; label: string; botao: string }[] = [
  { tipo: 'entrada', label: 'Início do expediente', botao: 'Iniciar expediente' },
  { tipo: 'almoco_saida', label: 'Saída para o almoço', botao: 'Sair para o almoço' },
  { tipo: 'almoco_volta', label: 'Volta do almoço', botao: 'Voltar do almoço' },
  { tipo: 'saida', label: 'Fim do expediente', botao: 'Finalizar expediente' },
];
export const pontoLabel = (t: PontoTipo) => PONTO_TIPOS.find((x) => x.tipo === t)?.label ?? t;

export type PontoDia = Partial<Record<PontoTipo, PontoRegistro>>;

/** Agrupa as batidas por dia (AAAA-MM-DD). */
export function porDia(rows: PontoRegistro[]): Map<string, PontoDia> {
  const m = new Map<string, PontoDia>();
  for (const r of rows) {
    const d = m.get(r.dia) ?? {};
    d[r.tipo] = r;
    m.set(r.dia, d);
  }
  return m;
}

/** Próxima batida do dia (null = expediente encerrado). Dá para finalizar sem ter almoçado. */
export function proximas(d: PontoDia): PontoTipo[] {
  if (d.saida) return [];
  if (!d.entrada) return ['entrada'];
  if (!d.almoco_saida) return ['almoco_saida', 'saida'];
  if (!d.almoco_volta) return ['almoco_volta'];
  return ['saida'];
}

const ms = (r?: PontoRegistro) => (r ? Date.parse(r.at) : null);

/** Minutos trabalhados no dia; com `agora`, conta até agora o trecho que ainda está aberto. */
export function minutosTrabalhados(d: PontoDia, agora?: number): number {
  const e = ms(d.entrada), as = ms(d.almoco_saida), av = ms(d.almoco_volta), s = ms(d.saida);
  if (e == null) return 0;
  let total = 0;
  if (as != null) {
    total += as - e;
    if (av != null) total += (s ?? agora ?? av) - av;
  } else {
    total += (s ?? agora ?? e) - e;
  }
  return Math.max(0, Math.round(total / 60000));
}

/** Minutos de almoço (aberto conta até agora). */
export function minutosAlmoco(d: PontoDia, agora?: number): number {
  const as = ms(d.almoco_saida), av = ms(d.almoco_volta);
  if (as == null) return 0;
  return Math.max(0, Math.round(((av ?? agora ?? as) - as) / 60000));
}

export const fmtMin = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;

/** Situação agora, para o resumo. */
export function situacao(d: PontoDia): { label: string; tone: 'off' | 'on' | 'lunch' | 'done' } {
  if (d.saida) return { label: 'Expediente encerrado', tone: 'done' };
  if (d.almoco_saida && !d.almoco_volta) return { label: 'No almoço', tone: 'lunch' };
  if (d.entrada) return { label: 'Trabalhando', tone: 'on' };
  return { label: 'Ainda não bateu o ponto', tone: 'off' };
}
