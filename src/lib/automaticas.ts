/* Demandas automáticas do mês: calendário de conteúdo (texto → arte) e roteiros. Regras de datas, sem banco. */
import { addDays, worksOn } from './alteracoes';
import { addMonths } from './format';

export type AutoTipo = 'calendario' | 'roteiros';
export type AutoDemanda = {
  id: string; client_id: string; tipo: AutoTipo; profile_id: string | null; designer_id: string | null;
  quantidade: number; ativo: boolean;
};
export type AutoCiclo = {
  id: string; ref_month: string; periodo_ini: string; periodo_fim: string;
  texto_ini: string; texto_fim: string; arte_fim: string; fracao: number; criado_em: string | null; criado_n: number;
};

/** A partir deste mês (do conteúdo), o ciclo segue a regra padrão. Antes disso, só os ciclos cadastrados. */
export const AUTO_PADRAO_DESDE = '2027-03';
/** Regra padrão: no mês anterior, texto do dia 5 ao 15, artes até o dia 20 (dia 25 vai para o cliente). */
export const PADRAO = { textoIni: 5, textoFim: 15, arteFim: 20 };

export function cicloPadrao(ref: string): Omit<AutoCiclo, 'id' | 'criado_em' | 'criado_n'> {
  const ant = addMonths(ref, -1);
  const d = (n: number) => `${ant}-${String(n).padStart(2, '0')}`;
  const [y, m] = ref.split('-').map(Number);
  const fim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    ref_month: ref, periodo_ini: `${ref}-01`, periodo_fim: `${ref}-${String(fim).padStart(2, '0')}`,
    texto_ini: d(PADRAO.textoIni), texto_fim: d(PADRAO.textoFim), arte_fim: d(PADRAO.arteFim), fracao: 1,
  };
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

export type PlanoItem = { auto: AutoDemanda; texto: string; arte: string | null };

/**
 * O plano de um ciclo: o prazo de cada texto (espalhado pelos dias de quem escreve, sem o dia em que sobe)
 * e de cada arte (pelos dias da designer, sempre depois do texto).
 */
export function planejar(ciclo: Pick<AutoCiclo, 'texto_ini' | 'texto_fim' | 'arte_fim'>, autos: AutoDemanda[], diasDe: (id: string) => number[], hoje = ciclo.texto_ini): PlanoItem[] {
  const ini = hoje > ciclo.texto_ini ? hoje : ciclo.texto_ini;
  const ativos = autos.filter((a) => a.ativo && a.profile_id);
  const out: PlanoItem[] = [];
  // texto: por pessoa, calendários primeiro (vão para a arte), depois roteiros
  const porPessoa = new Map<string, AutoDemanda[]>();
  for (const a of ativos) porPessoa.set(a.profile_id!, [...(porPessoa.get(a.profile_id!) ?? []), a]);
  for (const [pid, lista] of porPessoa) {
    const ord = [...lista].sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'calendario' ? -1 : 1));
    let dias = diasDeEntrega(diasDe(pid), ini, ciclo.texto_fim);
    if (!dias.length) dias = [proximoDia(diasDe(pid), ini)];
    espalhar(ord.length, dias).forEach((d, i) => out.push({ auto: ord[i], texto: d, arte: null }));
  }
  // arte: por designer, na ordem dos textos
  const porDesigner = new Map<string, PlanoItem[]>();
  for (const it of out) if (it.auto.tipo === 'calendario' && it.auto.designer_id) porDesigner.set(it.auto.designer_id, [...(porDesigner.get(it.auto.designer_id) ?? []), it]);
  for (const [did, lista] of porDesigner) {
    lista.sort((a, b) => a.texto.localeCompare(b.texto));
    const days = diasDe(did);
    const dias = diasDeEntrega(days, ini, ciclo.arte_fim);
    const sug = espalhar(lista.length, dias);
    lista.forEach((it, i) => {
      const s = sug[i];
      it.arte = s && s > it.texto ? s : (dias.find((d) => d > it.texto) ?? proximoDia(days, it.texto));
    });
  }
  return out;
}
