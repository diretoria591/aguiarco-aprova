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

/** Minutos do dia (0–1439) de um instante, no fuso da agência. */
function minutoDoDia(iso: string): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: process.env.NEXT_PUBLIC_TIMEZONE || 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(iso));
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return g('hour') * 60 + g('minute');
}
export const fmtHora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export type ResumoMes = {
  dias: number; total: number; media: number;
  inicioMedio: number | null; fimMedio: number | null; almocoMedio: number | null;
  /** Dias que ficaram sem alguma batida (ex.: esqueceu de finalizar). Hoje não conta. */
  incompletos: { dia: string; falta: string[] }[];
  maisLongo: { dia: string; min: number } | null;
};

/** Resumo do mês de uma pessoa (dias encerrados; hoje entra só se já finalizou). */
export function resumoMes(rows: PontoRegistro[], today: string): ResumoMes {
  const dias = [...porDia(rows).entries()].filter(([d, x]) => d < today || !!x.saida).sort((a, b) => a[0].localeCompare(b[0]));
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
  const mins = dias.map(([d, x]) => ({ d, m: minutosTrabalhados(x) }));
  const total = mins.reduce((s, x) => s + x.m, 0);
  const incompletos = dias
    .map(([d, x]) => ({
      dia: d,
      falta: [!x.entrada && 'início', x.almoco_saida && !x.almoco_volta && 'volta do almoço', !x.saida && 'fim'].filter(Boolean) as string[],
    }))
    .filter((x) => x.falta.length);
  const longo = mins.reduce<{ d: string; m: number } | null>((b, x) => (!b || x.m > b.m ? x : b), null);
  return {
    dias: dias.length, total, media: dias.length ? Math.round(total / dias.length) : 0,
    inicioMedio: avg(dias.filter(([, x]) => x.entrada).map(([, x]) => minutoDoDia(x.entrada!.at))),
    fimMedio: avg(dias.filter(([, x]) => x.saida).map(([, x]) => minutoDoDia(x.saida!.at))),
    almocoMedio: avg(dias.filter(([, x]) => x.almoco_saida && x.almoco_volta).map(([, x]) => minutosAlmoco(x))),
    incompletos,
    maisLongo: longo && longo.m > 0 ? { dia: longo.d, min: longo.m } : null,
  };
}
