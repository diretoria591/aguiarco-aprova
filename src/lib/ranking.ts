/*
 * Ranking do mês: só pontua o que foi ENTREGUE e CONCLUÍDO (a Kim ou o João conferiram e marcaram como concluída).
 * - Entregue antes do prazo: +15. No dia do prazo: +10. Atrasada: −5.
 * - Não voltou para ajuste (sem retrabalho): +5 a mais.
 * - Radar parado (a partir de jan/2027): −5 por dia útil em que o aviso ficou à mostra sem ninguém marcar nada.
 * O total do mês não fica abaixo de zero.
 * O que está aberto (no prazo ou atrasado) e o que foi entregue mas ainda espera conferir não aparece e não pontua.
 * Demanda que a pessoa recebeu no dia do prazo ou depois (passada por alguém, já atrasada) tem prazo até o próximo dia de entrega dela.
 * Conta a demanda no mês do prazo. Rotinas e tarefas de postar (stories, TikTok…) não contam; a partir de jan/2027,
 * tarefas de agendar e de republicar também não.
 * O mês fecha no último dia: o que for entregue a partir do dia 1º do mês seguinte não pontua mais (nem lá, nem cá).
 * A conferência da Kim/João pode sair depois (até o dia 5), mas a entrega precisa ser do mês. Dia 5 sai a ganhadora.
 */
/** Mínimo de entregas concluídas no mês para concorrer ao prêmio. */
export const MIN_ENTREGAS = 5;
/** Depois de "Já vi", o aviso volta depois desses dias (ou na hora, se alguém passar). */
export const AVISO_DIAS = 3;
/** Pontos de cada entrega concluída. */
export const PONTOS = { antes: 15, noDia: 10, atrasada: -5, semRetrabalho: 5, radar: -5 } as const;
/** Tarefas de agendar e de republicar param de pontuar a partir deste mês (como postar). */
export const AGENDAR_FORA_DESDE = '2027-01';
/** O desconto do radar vale a partir deste mês. */
export const RADAR_DESDE = '2027-01';

export type RankItem = { id: string; profile_id: string; titulo: string; due: string; entregue: string | null; retrabalho: boolean; /** prazo que vale para ela, quando recebeu já no prazo ou atrasada */ prazo?: string; /** entregue, mas ainda falta conferir e marcar como concluída: não conta */ conferir?: boolean; /** desconto do radar parado (não é entrega) */ radar?: boolean };
export type RankPessoa = { id: string; nome: string; dias: number[]; foto?: string | null; max?: number | null };
export type RankLinha = {
  id: string; nome: string; foto?: string | null;
  total: number;
  /** concluídas no mês */
  entregas: number;
  /** concluídas entregues até o prazo (antes + no dia) */
  noPrazoN: number;
  antes: number; noDia: number;
  /** concluídas entregues depois do prazo */
  atrasadas: number;
  /** concluídas que não voltaram para ajuste */
  semRetrabalho: number;
  /** dias de radar parado (−5 cada) */
  radar: number;
  posicao: number; elegivel: boolean;
};

/** Recebida no dia do prazo ou depois: entregar até o novo prazo conta como no dia (não dá para entregar "antes"). */
const situacao = (i: RankItem): 'antes' | 'prazo' | 'atrasada' =>
  i.prazo ? (i.entregue! <= i.prazo ? 'prazo' : 'atrasada') : i.entregue! < i.due ? 'antes' : i.entregue === i.due ? 'prazo' : 'atrasada';

/** Último dia do mês ("2026-12" → "2026-12-31"). */
export const fimDoMes = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
/** Só o que já pontua: entregue (até o último dia do mês) e concluído, com prazo no mês. */
const pontuam = (itens: RankItem[], id: string, mes: string) => {
  const fim = fimDoMes(mes);
  return itens.filter((i) => i.profile_id === id && !i.radar && i.due.slice(0, 7) === mes && !!i.entregue && i.entregue <= fim && !i.conferir);
};

export function calcular(pessoas: RankPessoa[], itens: RankItem[], mes: string, _hoje?: string): RankLinha[] {
  const linhas = pessoas.map((p): RankLinha => {
    const meus = pontuam(itens, p.id, mes);
    const antes = meus.filter((i) => situacao(i) === 'antes').length;
    const noDia = meus.filter((i) => situacao(i) === 'prazo').length;
    const atrasadas = meus.length - antes - noDia;
    const semRetrabalho = meus.filter((i) => !i.retrabalho).length;
    const radar = mes >= RADAR_DESDE ? itens.filter((i) => i.radar && i.profile_id === p.id && i.due.slice(0, 7) === mes).length : 0;
    const bruto = antes * PONTOS.antes + noDia * PONTOS.noDia + atrasadas * PONTOS.atrasada + semRetrabalho * PONTOS.semRetrabalho + radar * PONTOS.radar;
    return {
      id: p.id, nome: p.nome, foto: p.foto ?? null, total: Math.max(0, bruto), entregas: meus.length,
      noPrazoN: antes + noDia, antes, noDia, atrasadas, semRetrabalho, radar, posicao: 0, elegivel: meus.length >= MIN_ENTREGAS,
    };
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

export type DetalheSit = 'antes' | 'prazo' | 'atrasada';
/** Quanto a demanda valeu. */
export const valor = (d: Detalhe) => (d.sit === 'antes' ? PONTOS.antes : d.sit === 'prazo' ? PONTOS.noDia : PONTOS.atrasada) + (d.retrabalho ? 0 : PONTOS.semRetrabalho);
export type Detalhe = RankItem & { sit: DetalheSit };

/** Como a pessoa fez os pontos: só as demandas que pontuaram (mais recentes primeiro). */
export function detalhar(p: RankPessoa, itens: RankItem[], mes: string, _hoje?: string): Detalhe[] {
  return pontuam(itens, p.id, mes)
    .map((i): Detalhe => ({ ...i, sit: situacao(i) }))
    .sort((a, b) => b.entregue!.localeCompare(a.entregue!));
}
