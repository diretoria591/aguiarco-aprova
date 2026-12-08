/* Demandas automáticas do mês: calendário de conteúdo (texto → arte) e roteiros. Regras de datas, sem banco. */
import { addDays, worksOn } from './alteracoes';
import { addMonths } from './format';

export type AutoTipo = 'calendario' | 'roteiros';
export type AutoDemanda = {
  id: string; client_id: string; tipo: AutoTipo; profile_id: string | null; designer_id: string | null;
  quantidade: number; ativo: boolean; nome: string;
};
export type AutoCiclo = {
  id: string; ref_month: string; periodo_ini: string; periodo_fim: string;
  /** dia em que as demandas sobem */
  sobe_em: string;
  /** calendários: prazos depois de texto_ini, até texto_fim; artes até arte_fim */
  texto_ini: string; texto_fim: string; arte_fim: string;
  /** roteiros: prazos depois de sobe_em, até roteiro_fim */
  roteiro_fim: string;
  fracao: number; recado: string; esperar_ok: boolean; criado_em: string | null; criado_n: number;
};

/** A partir deste mês (do conteúdo), o ciclo segue a regra padrão. Antes disso, só os ciclos cadastrados. */
export const AUTO_PADRAO_DESDE = '2027-03';
/** Regra padrão (no mês anterior): sobe dia 5, calendários até 15, artes até 20, roteiros até 20 (dia 25 vai para o cliente). */
export const PADRAO = { sobe: 5, textoFim: 15, arteFim: 20, roteiroFim: 20 };
/** Roteiros em partes de até 5 (para diluir). */
export const PARTE_MAX = 5;

export function cicloPadrao(ref: string): Omit<AutoCiclo, 'id' | 'criado_em' | 'criado_n'> {
  const ant = addMonths(ref, -1);
  const d = (n: number) => `${ant}-${String(n).padStart(2, '0')}`;
  const [y, m] = ref.split('-').map(Number);
  const fim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    ref_month: ref, periodo_ini: `${ref}-01`, periodo_fim: `${ref}-${String(fim).padStart(2, '0')}`,
    sobe_em: d(PADRAO.sobe), texto_ini: d(PADRAO.sobe), texto_fim: d(PADRAO.textoFim), arte_fim: d(PADRAO.arteFim), roteiro_fim: d(PADRAO.roteiroFim),
    fracao: 1, recado: '', esperar_ok: false,
  };
}

/** Quantidade de roteiros do ciclo (meio mês = metade) dividida em partes de até 5: 10 → [5, 5], 8 → [4, 4]. */
export function partes(quantidade: number, fracao: number): number[] {
  const q = Math.max(1, Math.round(quantidade * (Number(fracao) || 1)));
  const n = Math.ceil(q / PARTE_MAX);
  return Array.from({ length: n }, (_, i) => Math.floor(q / n) + (i < q % n ? 1 : 0));
}

/** Dias de entrega da pessoa entre `de` (exclusivo) e `ate` (inclusivo). */
export function diasDeEntrega(days: number[], de: string, ate: string): string[] {
  const out: string[] = [];
  for (let d = addDays(de, 1); d <= ate && out.length < 60; d = addDays(d, 1)) if (worksOn(days, d)) out.push(d);
  return out;
}
/** Primeiro dia de entrega depois de `ymd`. */
function proximoDia(days: number[], ymd: string) {
  let d = addDays(ymd, 1);
  for (let i = 0; i < 60 && !worksOn(days, d); i++) d = addDays(d, 1);
  return d;
}

/** Espalha `n` entregas pelos dias, em ordem (diluir: o mesmo tanto em cada dia). */
export function espalhar(n: number, dias: string[]): string[] {
  if (!dias.length) return [];
  return Array.from({ length: n }, (_, i) => dias[Math.floor((i * dias.length) / n)]);
}

export type PlanoItem = { auto: AutoDemanda; parte: number; partes: number; quantidade: number; texto: string; arte: string | null };

/**
 * Escolhe o dia de cada entrega: dentro da janela de cada uma, o dia de entrega da pessoa com menos coisa
 * (diluir), começando pelas janelas que fecham antes. `carga` começa com o que a pessoa já tem.
 */
function distribuir<T>(itens: T[], janela: (t: T) => [string, string], days: number[], carga: Map<string, number>, set: (t: T, d: string) => void, tarde: (t: T) => boolean = () => false) {
  const ord = itens.map((t, i) => ({ t, i, j: janela(t) })).sort((a, b) => a.j[1].localeCompare(b.j[1]) || a.i - b.i);
  for (const { t, j } of ord) {
    let dias = diasDeEntrega(days, j[0], j[1]);
    if (!dias.length) dias = [proximoDia(days, j[0])];
    // empate: roteiros ficam para mais perto do prazo (mais tempo); calendários, para mais cedo (sobra tempo para a arte)
    if (tarde(t)) dias = [...dias].reverse();
    let best = dias[0];
    for (const d of dias) if ((carga.get(d) ?? 0) < (carga.get(best) ?? 0)) best = d;
    carga.set(best, (carga.get(best) ?? 0) + 1);
    set(t, best);
  }
}

/**
 * O plano de um ciclo: calendários (texto → arte) e roteiros em partes, com os prazos espalhados
 * pelos dias de entrega de cada pessoa. A arte é sempre depois do texto.
 */
export function planejar(ciclo: Pick<AutoCiclo, 'sobe_em' | 'texto_ini' | 'texto_fim' | 'arte_fim' | 'roteiro_fim' | 'fracao'>, autos: AutoDemanda[], diasDe: (id: string) => number[], hoje = ciclo.sobe_em,
  /** o que cada pessoa já tem em cada dia (para não empilhar) */
  jaTem: (id: string) => Record<string, number> = () => ({})): PlanoItem[] {
  const depoisDe = (d: string) => (hoje > d ? hoje : d);
  const out: PlanoItem[] = [];
  for (const a of autos.filter((x) => x.ativo && x.profile_id)) {
    if (a.tipo === 'calendario') out.push({ auto: a, parte: 0, partes: 1, quantidade: 1, texto: '', arte: null });
    else partes(a.quantidade, ciclo.fracao).forEach((q, i, all) => out.push({ auto: a, parte: i, partes: all.length, quantidade: q, texto: '', arte: null }));
  }
  const janela = (it: PlanoItem): [string, string] => it.auto.tipo === 'calendario'
    ? [depoisDe(ciclo.texto_ini), ciclo.texto_fim] : [depoisDe(ciclo.sobe_em), ciclo.roteiro_fim];
  for (const pid of new Set(out.map((it) => it.auto.profile_id!))) {
    distribuir(out.filter((it) => it.auto.profile_id === pid), janela, diasDe(pid), new Map(Object.entries(jaTem(pid))), (it, d) => { it.texto = d; }, (it) => it.auto.tipo !== 'calendario');
  }
  // partes do mesmo cliente em ordem: a parte 1 vence primeiro
  for (const a of new Set(out.filter((it) => it.partes > 1).map((it) => it.auto))) {
    const l = out.filter((it) => it.auto === a).sort((x, y) => x.parte - y.parte);
    const datas = l.map((it) => it.texto).sort();
    l.forEach((it, i) => { it.texto = datas[i]; });
  }
  // artes: pela designer, depois do texto de cada calendário
  for (const did of new Set(out.filter((it) => it.auto.tipo === 'calendario' && it.auto.designer_id).map((it) => it.auto.designer_id!))) {
    const lista = out.filter((it) => it.auto.tipo === 'calendario' && it.auto.designer_id === did);
    lista.sort((a, b) => a.texto.localeCompare(b.texto));
    distribuir(lista, (it) => [it.texto, ciclo.arte_fim], diasDe(did), new Map(Object.entries(jaTem(did))), (it, d) => { it.arte = d; });
  }
  return out;
}
