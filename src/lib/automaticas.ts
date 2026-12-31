/* Demandas automáticas do mês: calendário de conteúdo (texto → arte) e roteiros. Regras de datas, sem banco. */
import { addDays, worksOn } from './alteracoes';
import { addMonths } from './format';

export type AutoTipo = 'calendario' | 'roteiros';
export type AutoDemanda = {
  id: string; client_id: string; tipo: AutoTipo; profile_id: string | null; designer_id: string | null;
  quantidade: number; ativo: boolean; nome: string;
  /** recado extra no briefing */
  obs?: string;
  /** texto da quantidade no calendário (no lugar do texto do contrato) */
  meta_texto?: string;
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
  /** o que este ciclo sobe: os dois, só os calendários ou só os roteiros */
  so: CicloSo;
};
/** Roteiros vêm um mês antes do calendário: o cliente grava e a Renata coloca o vídeo no calendário. */
export type CicloSo = 'ambos' | 'calendario' | 'roteiros';

/** A partir deste mês (do conteúdo), o ciclo segue a regra padrão. Antes disso, só os ciclos cadastrados. */
export const AUTO_PADRAO_DESDE = '2027-03';
/**
 * Regra padrão. Calendário do mês M: sobe dia 1º do mês anterior, copies na 1ª semana (até dia 7), artes na 2ª (até 14);
 * por volta do dia 15 vai para o cliente, com tempo para alterações e agendamento.
 * Roteiros do mês M: um mês antes do calendário (sobem dia 1º e ficam prontos até 20, dois meses antes),
 * para o cliente gravar e a Renata colocar os vídeos no calendário.
 */
export const PADRAO = { sobe: 1, textoFim: 7, arteFim: 14, roteiroFim: 20 };
/** Roteiros em partes de até 5 (para diluir). */
export const PARTE_MAX = 5;

export function cicloPadrao(ref: string, so: 'calendario' | 'roteiros'): Omit<AutoCiclo, 'id' | 'criado_em' | 'criado_n'> {
  const ant = addMonths(ref, so === 'roteiros' ? -2 : -1);
  const d = (n: number) => `${ant}-${String(n).padStart(2, '0')}`;
  const [y, m] = ref.split('-').map(Number);
  const fim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    ref_month: ref, periodo_ini: `${ref}-01`, periodo_fim: `${ref}-${String(fim).padStart(2, '0')}`, so,
    sobe_em: d(PADRAO.sobe), texto_ini: d(PADRAO.sobe), texto_fim: d(so === 'roteiros' ? PADRAO.roteiroFim : PADRAO.textoFim),
    arte_fim: d(PADRAO.arteFim), roteiro_fim: d(PADRAO.roteiroFim),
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
export function proximoDia(days: number[], ymd: string) {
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
export function planejar(ciclo: Pick<AutoCiclo, 'sobe_em' | 'texto_ini' | 'texto_fim' | 'arte_fim' | 'roteiro_fim' | 'fracao'> & { so?: CicloSo }, autos: AutoDemanda[], diasDe: (id: string) => number[], hoje = ciclo.sobe_em,
  /** o que cada pessoa já tem em cada dia (para não empilhar) */
  jaTem: (id: string) => Record<string, number> = () => ({})): PlanoItem[] {
  const depoisDe = (d: string) => (hoje > d ? hoje : d);
  const out: PlanoItem[] = [];
  const so = ciclo.so ?? 'ambos';
  for (const a of autos.filter((x) => x.ativo && x.profile_id && (so === 'ambos' || x.tipo === so))) {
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

/* ---------- Briefing das demandas do mês (com direcionamento, não só o título) ---------- */

export type BriefingInfo = {
  tipo: AutoTipo; pessoa: string; cliente: string; ref_month: string; periodo_ini: string; periodo_fim: string; fracao: number;
  /** meta do contrato ("4 conteúdos por semana no feed") e máximo de posts no mês */
  metaObs?: string | null; metaPosts?: number | null; metaPostsMin?: number | null;
  quantidade: number; parte: number; partes: number;
  /** nome do grupo (vários clientes num documento só) */
  grupo?: string;
  designer?: string | null; arteDue?: string | null; recado?: string;
  /** recado do cliente (ex.: quem passou a fazer) */
  obs?: string;
  /** o que o cliente pediu de alteração ou reprovou no último mês (para não ter retrabalho) */
  pedidos?: string[];
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ddmm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
/** "fevereiro" ou "2ª quinzena de janeiro (16 a 31/01)" */
export function periodoAuto(c: { ref_month: string; periodo_ini: string; periodo_fim: string; fracao: number }) {
  const mes = MESES[Number(c.ref_month.slice(5, 7)) - 1];
  if (Number(c.fracao) >= 1) return mes;
  const q = Number(c.periodo_ini.slice(8, 10)) > 10 ? '2ª quinzena' : '1ª quinzena';
  return `${q} de ${mes} (${ddmm(c.periodo_ini)} a ${ddmm(c.periodo_fim)})`;
}
/** Nome que aparece na demanda: "Calendário de conteúdo · fevereiro", "Roteiros · fevereiro (parte 1 de 4)". */
export function nomeAuto(b: Pick<BriefingInfo, 'tipo' | 'ref_month' | 'periodo_ini' | 'periodo_fim' | 'fracao' | 'parte' | 'partes'>) {
  const p = periodoAuto(b);
  return b.tipo === 'calendario' ? `Calendário de conteúdo · ${p}` : `Roteiros · ${p}${b.partes > 1 ? ` · parte ${b.parte + 1} de ${b.partes}` : ''}`;
}

/** "Atenção para não ter retrabalho": o que o cliente pediu de alteração ou reprovou no último mês. */
export function atencaoPedidos(cliente: string, pedidos: string[]) {
  return [
    `⚠️ Atenção para não ter retrabalho: no último mês, ${cliente} pediu estas mudanças no texto (copy) ou reprovou estes conteúdos. Leve isso em conta agora, para não repetir o mesmo erro:`,
    ...pedidos.map((p) => `• ${p}`),
  ].join('\n');
}

/** O briefing que a pessoa lê: o que fazer, a meta do cliente, como entregar e o que acontece depois. */
export function briefingAuto(b: BriefingInfo) {
  const per = (Number(b.fracao) < 1 ? 'a ' : '') + periodoAuto(b);
  const linhas: string[] = [`Oi, ${b.pessoa}!`];
  if (b.recado) linhas.push(b.recado);
  if (b.tipo === 'calendario') {
    const meio = Number(b.fracao) < 1;
    const max = b.metaPosts ?? 0;
    const min = b.metaPostsMin ?? max;
    // quantidade do contrato (no mês); meio mês = metade
    const qtd = !max ? '' : min > 0 && min < max ? `de ${min} a ${max} posts no mês` : min === 0 && max ? `até ${max} posts no mês` : `${max} posts no mês`;
    const posts = max ? Math.round(max * (Number(b.fracao) || 1)) : 0;
    if (b.obs) linhas.push(b.obs);
    linhas.push(`O que fazer: montar o calendário de conteúdo de ${b.cliente} para ${per}, com as copies e os textos de cada post.`);
    if (qtd || b.metaObs) linhas.push(`Quantidade pelo contrato: ${qtd || b.metaObs}${qtd && b.metaObs ? ` · ${b.metaObs}` : ''}.${meio && posts ? ` Para esta quinzena, uns ${posts} posts.` : ''}`);
    linhas.push([
      'Em cada post, coloque:',
      '• data de publicação',
      '• formato (feed, carrossel, reels ou stories)',
      '• tema e objetivo do post',
      '• copy da arte (o texto que vai na imagem)',
      '• legenda com CTA',
    ].join('\n'));
    if (b.pedidos?.length) linhas.push(atencaoPedidos(b.cliente, b.pedidos));
    linhas.push(/sem planejamento/i.test(b.metaObs ?? '') ? 'Lembre das datas comemorativas do período.' : 'Siga o planejamento estratégico do cliente e lembre das datas comemorativas do período.');
    linhas.push('Como entregar: cole o link do Google Doc (ou do Drive) com o calendário e marque como entregue.');
    linhas.push(b.designer
      ? `Depois: o calendário vai sozinho para a ${b.designer} fazer as artes${b.arteDue ? ` (prazo dela: ${ddmm(b.arteDue)})` : ''}. Quando ela entregar, a Kim e o João conferem e mandam para o cliente aprovar.`
      : 'Depois: a Kim e o João conferem e mandam para o cliente aprovar.');
  } else {
    linhas.push(`O que fazer: escrever ${b.quantidade} roteiros de vídeo ${b.grupo ? `de ${b.grupo}` : `de ${b.cliente}`} para ${per}.`
      + (b.partes > 1 ? ` Esta é a parte ${b.parte + 1} de ${b.partes}: as outras partes têm outros prazos e podem ficar no mesmo documento.` : ''));
    if (b.obs) linhas.push(b.obs);
    if (b.pedidos?.length) linhas.push(atencaoPedidos(b.cliente, b.pedidos));
    linhas.push('Em cada roteiro: gancho (os primeiros 3 segundos), desenvolvimento e CTA. Pense no que dá para gravar e siga o planejamento do mês.');
    linhas.push('Como entregar: escreva os roteiros aqui no Aprova ou cole o link do Google Doc e marque como entregue.');
    linhas.push('Depois: a Kim e o João revisam e mandam para a gravação.');
  }
  return linhas.join('\n\n');
}
