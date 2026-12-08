/*
 * Ranking do mês: só pontua o que foi ENTREGUE e CONCLUÍDO (a Kim ou o João conferiram e marcaram como concluída).
 * - Cada demanda concluída que foi entregue até o prazo: +1 ponto.
 * - Cada demanda concluída que foi entregue depois do prazo: perde 1 ponto (−1). O total não fica abaixo de zero.
 * O que está aberto (no prazo ou atrasado) e o que foi entregue mas ainda espera conferir não aparece e não pontua.
 * Conta a demanda no mês do prazo. Agendamento e rotinas não contam. Dia 5 fecha o mês anterior e sai a ganhadora.
 */
/** Mínimo de entregas concluídas no mês para concorrer ao prêmio. */
export const MIN_ENTREGAS = 5;
/** Depois de "Já vi", o aviso volta depois desses dias (ou na hora, se alguém passar). */
export const AVISO_DIAS = 3;

export type RankItem = { id: string; profile_id: string; titulo: string; due: string; entregue: string | null; retrabalho: boolean; /** entregue, mas ainda falta conferir e marcar como concluída: não conta */ conferir?: boolean };
export type RankPessoa = { id: string; nome: string; dias: number[]; foto?: string | null; max?: number | null };
export type RankLinha = {
  id: string; nome: string; foto?: string | null;
  total: number;
  /** concluídas no mês */
  entregas: number;
  /** concluídas entregues até o prazo (+1 cada) */
  noPrazoN: number;
  /** concluídas entregues depois do prazo (−1 cada) */
  atrasadas: number;
  posicao: number; elegivel: boolean;
};

/** Só o que já pontua: entregue e concluído, com prazo no mês. */
const pontuam = (itens: RankItem[], id: string, mes: string) => itens.filter((i) => i.profile_id === id && i.due.slice(0, 7) === mes && !!i.entregue && !i.conferir);

export function calcular(pessoas: RankPessoa[], itens: RankItem[], mes: string, _hoje?: string): RankLinha[] {
  const linhas = pessoas.map((p): RankLinha => {
    const meus = pontuam(itens, p.id, mes);
    const noPrazoN = meus.filter((i) => i.entregue! <= i.due).length;
    const atrasadas = meus.length - noPrazoN;
    return { id: p.id, nome: p.nome, foto: p.foto ?? null, total: Math.max(0, noPrazoN - atrasadas), entregas: meus.length, noPrazoN, atrasadas, posicao: 0, elegivel: meus.length >= MIN_ENTREGAS };
  });
  // quem ainda não tem o mínimo de entregas fica depois; empate: mais no prazo
  linhas.sort((a, b) => Number(b.elegivel) - Number(a.elegivel) || b.total - a.total || b.noPrazoN - a.noPrazoN || a.nome.localeCompare(b.nome, 'pt-BR'));
  linhas.forEach((l, i) => { l.posicao = i + 1; });
  return linhas;
}

export const pts = (n: number) => Math.round(n);

/**
 * O que falta para passar quem está logo na frente: entregar hoje as próximas demandas no prazo (as que vencem antes primeiro).
 * Volta quantas e quais; k = 0 quando nem entregando tudo que está aberto dá.
 */
export function paraPassar(pessoas: RankPessoa[], itens: RankItem[], mes: string, hoje: string, meId: string) {
  const linhas = calcular(pessoas, itens, mes, hoje);
  const eu = linhas.find((l) => l.id === meId);
  if (!eu || eu.posicao === 1) return null;
  const alvo = linhas[eu.posicao - 2];
  const abertas = itens.filter((i) => i.profile_id === meId && !i.entregue && !i.conferir && i.due >= hoje && i.due.slice(0, 7) === mes)
    .sort((a, b) => a.due.localeCompare(b.due));
  for (let k = 1; k <= Math.min(15, abertas.length); k++) {
    const feitas = new Set(abertas.slice(0, k).map((i) => i.id));
    const l = calcular(pessoas, itens.map((i) => (feitas.has(i.id) ? { ...i, entregue: hoje } : i)), mes, hoje);
    if (l.find((x) => x.id === meId)!.posicao < l.find((x) => x.id === alvo.id)!.posicao) return { alvo, k, itens: abertas.slice(0, k) };
  }
  return { alvo, k: 0, itens: [] as RankItem[] };
}

export type DetalheSit = 'prazo' | 'atrasada';
export type Detalhe = RankItem & { sit: DetalheSit };

/** Como a pessoa fez os pontos: só as demandas que pontuaram (mais recentes primeiro). */
export function detalhar(p: RankPessoa, itens: RankItem[], mes: string, _hoje?: string): Detalhe[] {
  return pontuam(itens, p.id, mes)
    .map((i): Detalhe => ({ ...i, sit: i.entregue! <= i.due ? 'prazo' : 'atrasada' }))
    .sort((a, b) => b.entregue!.localeCompare(a.entregue!));
}
