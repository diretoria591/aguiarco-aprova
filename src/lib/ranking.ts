/*
 * Ranking do mês: cada demanda com prazo no mês conta para quem faz.
 * Só conta como entregue quando a Kim/João marcam como concluída (a data de entrega é a de quando a pessoa entregou).
 * Entregue e ainda esperando conferir: não conta nem a favor nem contra até ser concluída.
 * - No prazo (50%): entregues até o prazo ÷ (entregues + atrasadas ainda abertas). Justo com quem tem muita demanda:
 *   atraso num dia em que a pessoa estava acima do limite dela (mais entregas que o máximo por dia) conta pela metade.
 * - Quantidade (30%): só as entregues no prazo, por dia de trabalho da pessoa; a que mais entregou vale 100.
 *   Em escala de raiz quadrada: quem tem pouca demanda não fica tão para trás de quem tem muita.
 * - Sem retrabalho (20%): entregues que não voltaram para ajuste.
 * - Bônus (até +5): entregues antes do prazo.
 * Agendamento e rotinas não contam. Dia 5 fecha o mês anterior e sai a ganhadora.
 */
import { addDays } from './alteracoes';
import { diaSemana } from './rotinas';

export const PESOS = { noPrazo: 0.5, quantidade: 0.3, semRetrabalho: 0.2 } as const;
export const BONUS_MAX = 5;
/** Mínimo de entregas no mês para concorrer ao prêmio. */
export const MIN_ENTREGAS = 5;
/** Depois de "Já vi", o aviso volta depois desses dias (ou na hora, se alguém passar). */
export const AVISO_DIAS = 3;

export type RankItem = { id: string; profile_id: string; titulo: string; due: string; entregue: string | null; retrabalho: boolean; /** entregue, mas ainda falta conferir e marcar como concluída: não conta */ conferir?: boolean };
export type RankPessoa = { id: string; nome: string; dias: number[]; foto?: string | null; /** limite de entregas por dia (sem limite: 3) */ max?: number | null };
/** Sem limite cadastrado: acima disso no mesmo dia é dia cheio. */
export const LIMITE_PADRAO = 3;
/** Atraso em dia cheio pesa isso (metade). */
export const PESO_ATRASO_CHEIO = 0.5;
export type RankLinha = {
  id: string; nome: string; foto?: string | null;
  noPrazo: number; quantidade: number; semRetrabalho: number; bonus: number; total: number;
  entregas: number; noPrazoN: number; atrasadas: number; abertasAtrasadas: number; antes: number; retrabalhos: number;
  /** atrasos que foram em dia cheio (contaram pela metade) */
  atrasosCheios: number;
  posicao: number; elegivel: boolean;
};

const fimDoMes = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;

/** Dias de trabalho da pessoa no mês, até hoje (mínimo 1). */
export function diasTrabalhados(dias: number[], mes: string, hoje: string) {
  const fim = hoje < fimDoMes(mes) ? hoje : fimDoMes(mes);
  let n = 0;
  for (let d = `${mes}-01`; d <= fim; d = addDays(d, 1)) if (dias.includes(diaSemana(d))) n++;
  return Math.max(1, n);
}

export function calcular(pessoas: RankPessoa[], itens: RankItem[], mes: string, hoje: string): RankLinha[] {
  const base = pessoas.map((p) => {
    const doMes = itens.filter((i) => i.profile_id === p.id && i.due.slice(0, 7) === mes);
    // esperando conferir não conta (só entra no dia cheio)
    const meus = doMes.filter((i) => !i.conferir);
    const entregues = meus.filter((i) => i.entregue);
    const noPrazoN = entregues.filter((i) => i.entregue! <= i.due).length;
    const antes = entregues.filter((i) => i.entregue! < i.due).length;
    const abertasAtrasadas = meus.filter((i) => !i.entregue && i.due < hoje).length;
    const retrabalhos = entregues.filter((i) => i.retrabalho).length;
    // dias cheios: mais demandas com prazo no mesmo dia do que o limite da pessoa
    const porDia = new Map<string, number>();
    for (const i of doMes) porDia.set(i.due, (porDia.get(i.due) ?? 0) + 1);
    const limite = p.max || LIMITE_PADRAO;
    const atrasos = meus.filter((i) => (i.entregue ? i.entregue > i.due : i.due < hoje));
    const cheios = atrasos.filter((i) => (porDia.get(i.due) ?? 0) > limite).length;
    const pesoAtrasos = atrasos.length - cheios + cheios * PESO_ATRASO_CHEIO;
    const julgadas = noPrazoN + pesoAtrasos;
    return {
      p, entregas: entregues.length, noPrazoN, antes, abertasAtrasadas, retrabalhos, atrasosCheios: cheios,
      atrasadas: entregues.length - noPrazoN + abertasAtrasadas,
      noPrazo: julgadas ? (noPrazoN / julgadas) * 100 : 0,
      semRetrabalho: entregues.length ? ((entregues.length - retrabalhos) / entregues.length) * 100 : 0,
      bonus: entregues.length ? (antes / entregues.length) * BONUS_MAX : 0,
      ritmo: noPrazoN / diasTrabalhados(p.dias, mes, hoje),
    };
  });
  const maxRitmo = Math.max(0, ...base.map((b) => b.ritmo));
  const linhas = base.map((b) => {
    const quantidade = maxRitmo ? Math.sqrt(b.ritmo / maxRitmo) * 100 : 0;
    const total = PESOS.noPrazo * b.noPrazo + PESOS.quantidade * quantidade + PESOS.semRetrabalho * b.semRetrabalho + b.bonus;
    return {
      id: b.p.id, nome: b.p.nome, foto: b.p.foto ?? null,
      noPrazo: b.noPrazo, quantidade, semRetrabalho: b.semRetrabalho, bonus: b.bonus, total,
      entregas: b.entregas, noPrazoN: b.noPrazoN, atrasadas: b.atrasadas, abertasAtrasadas: b.abertasAtrasadas, antes: b.antes, retrabalhos: b.retrabalhos, atrasosCheios: b.atrasosCheios,
      posicao: 0, elegivel: b.entregas >= MIN_ENTREGAS,
    };
  });
  // quem ainda não tem o mínimo de entregas fica depois; empate: mais no prazo
  linhas.sort((a, b) => Number(b.elegivel) - Number(a.elegivel) || b.total - a.total || b.noPrazo - a.noPrazo || a.nome.localeCompare(b.nome, 'pt-BR'));
  linhas.forEach((l, i) => { l.posicao = i + 1; });
  return linhas;
}

export const pts = (n: number) => Math.round(n);

/**
 * O que falta para passar quem está logo na frente: entregar hoje as próximas demandas (as que vencem antes primeiro).
 * Volta quantas e quais; k = 0 quando nem entregando tudo que está aberto dá (aí é seguir no prazo).
 */
export function paraPassar(pessoas: RankPessoa[], itens: RankItem[], mes: string, hoje: string, meId: string) {
  const linhas = calcular(pessoas, itens, mes, hoje);
  const eu = linhas.find((l) => l.id === meId);
  if (!eu || eu.posicao === 1) return null;
  const alvo = linhas[eu.posicao - 2];
  const abertas = itens.filter((i) => i.profile_id === meId && !i.entregue && !i.conferir && i.due >= hoje && i.due.slice(0, 7) === mes)
    .sort((a, b) => a.due.localeCompare(b.due));
  for (let k = 1; k <= Math.min(10, abertas.length); k++) {
    const feitas = new Set(abertas.slice(0, k).map((i) => i.id));
    const sim = itens.map((i) => (feitas.has(i.id) ? { ...i, entregue: hoje } : i));
    const l = calcular(pessoas, sim, mes, hoje);
    const meu = l.find((x) => x.id === meId)!;
    const dele = l.find((x) => x.id === alvo.id)!;
    if (meu.posicao < dele.posicao) return { alvo, k, itens: abertas.slice(0, k) };
  }
  return { alvo, k: 0, itens: [] as RankItem[] };
}

export type DetalheSit = 'conferir' | 'antes' | 'prazo' | 'atrasada' | 'atrasada_cheio' | 'aberta_atrasada' | 'aberta_atrasada_cheio' | 'aberta';
export type Detalhe = RankItem & { sit: DetalheSit };

/** Como a pessoa fez os pontos: cada demanda com prazo no mês e o que ela valeu (mais recentes primeiro). */
export function detalhar(p: RankPessoa, itens: RankItem[], mes: string, hoje: string): Detalhe[] {
  const meus = itens.filter((i) => i.profile_id === p.id && i.due.slice(0, 7) === mes);
  const porDia = new Map<string, number>();
  for (const i of meus) porDia.set(i.due, (porDia.get(i.due) ?? 0) + 1);
  const cheio = (d: string) => (porDia.get(d) ?? 0) > (p.max || LIMITE_PADRAO);
  return meus.map((i): Detalhe => {
    const sit: DetalheSit = i.conferir ? 'conferir' : i.entregue
      ? i.entregue < i.due ? 'antes' : i.entregue === i.due ? 'prazo' : cheio(i.due) ? 'atrasada_cheio' : 'atrasada'
      : i.due < hoje ? (cheio(i.due) ? 'aberta_atrasada_cheio' : 'aberta_atrasada') : 'aberta';
    return { ...i, sit };
  }).sort((a, b) => (b.entregue ?? b.due).localeCompare(a.entregue ?? a.due));
}
