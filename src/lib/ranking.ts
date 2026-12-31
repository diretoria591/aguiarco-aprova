/*
 * Ranking do mês: só pontua o que foi ENTREGUE e CONCLUÍDO (a Kim ou o João conferiram e marcaram como concluída).
 * - Até dez/2026: entregue antes do prazo +15, no dia do prazo +10, atrasada −5; sem retrabalho +5 a mais.
 * - A partir de jan/2027 (PESOS_DESDE), cada demanda vale pelo tamanho (PONTOS_PESO), por unidade do pedido:
 *   pequena 5/3/−2 (+1 sem retrabalho) · média 10/6/−4 (+2) · grande 20/12/−8 (+4). Pedido da Kim (31/12).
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
/** Tamanho da demanda (a partir de jan/2027 os pontos dependem dele). */
export type Peso = 'pequena' | 'media' | 'grande';
export const PESO_LABEL: Record<Peso, string> = { pequena: 'Pequena', media: 'Média', grande: 'Grande' };
/** A partir deste mês, cada demanda vale pelo tamanho (e pedido com várias unidades conta por unidade). */
export const PESOS_DESDE = '2027-01';
/** Pontos por tamanho (jan/2027 em diante). */
export const PONTOS_PESO: Record<Peso, { antes: number; noDia: number; atrasada: number; semRetrabalho: number }> = {
  pequena: { antes: 5, noDia: 3, atrasada: -2, semRetrabalho: 1 },
  media: { antes: 10, noDia: 6, atrasada: -4, semRetrabalho: 2 },
  grande: { antes: 20, noDia: 12, atrasada: -8, semRetrabalho: 4 },
};
/** Tabela de pontos que vale no mês (antes de jan/2027: todas iguais às de PONTOS). */
export const pontosDe = (mes: string, peso: Peso | undefined) =>
  mes >= PESOS_DESDE ? PONTOS_PESO[peso ?? 'media'] : { antes: PONTOS.antes, noDia: PONTOS.noDia, atrasada: PONTOS.atrasada, semRetrabalho: PONTOS.semRetrabalho };
/** Quantas unidades a demanda conta no mês (antes de jan/2027: sempre 1). */
export const unidades = (mes: string, i: { qtd?: number }) => (mes >= PESOS_DESDE ? Math.max(1, Math.min(30, Math.round(i.qtd ?? 1))) : 1);

/** Demandas grandes pelo nome: calendário de conteúdo, identidade visual, site/landing page, planejamento. */
export const GRANDE_RE = /calend[aá]rio|identidade\s+visual|\bsite\b|landing|\blp\b|planejamento/i;
const pesoOk = (x: string | null | undefined): Peso | null => (x === 'pequena' || x === 'media' || x === 'grande' ? x : null);
/** Texto (roteiro_pedidos): roteiro e direcionamento de stories são médias; copy, legenda e texto, pequenas. */
export function pesoTexto(tipo: string | null | undefined, nome: string | null | undefined, escolhido?: string | null): Peso {
  return pesoOk(escolhido) ?? (GRANDE_RE.test(nome ?? '') ? 'grande' : tipo === 'roteiro' || tipo === 'stories' ? 'media' : 'pequena');
}
/** Arte (design_pedidos): só story/capa de reels é pequena; feed, carrossel e vídeo, médias. */
export function pesoArte(nome: string | null | undefined, formatos: string[] | null | undefined, formato: string | null | undefined, escolhido?: string | null): Peso {
  if (pesoOk(escolhido)) return pesoOk(escolhido)!;
  if (GRANDE_RE.test(nome ?? '')) return 'grande';
  const fs = formatos?.length ? formatos : [formato ?? 'feed'];
  return fs.every((f) => f === 'story' || f === 'capa_reels') ? 'pequena' : 'media';
}
/** Tarefa: o tamanho escolhido por quem criou; sem escolha, grande pelo nome ou média. */
export function pesoTarefa(titulo: string | null | undefined, escolhido?: string | null): Peso {
  return pesoOk(escolhido) ?? (GRANDE_RE.test(titulo ?? '') ? 'grande' : 'media');
}

/** Tarefas de agendar e de republicar param de pontuar a partir deste mês (como postar). */
export const AGENDAR_FORA_DESDE = '2027-01';
/** O desconto do radar vale a partir deste mês. */
export const RADAR_DESDE = '2027-01';

export type RankItem = { id: string; profile_id: string; titulo: string; due: string; entregue: string | null; retrabalho: boolean; /** prazo que vale para ela, quando recebeu já no prazo ou atrasada */ prazo?: string; /** entregue, mas ainda falta conferir e marcar como concluída: não conta */ conferir?: boolean; /** desconto do radar parado (não é entrega) */ radar?: boolean; /** tamanho (jan/2027 em diante) */ peso?: Peso; /** unidades do pedido (ex.: 4 roteiros) */ qtd?: number };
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
  /** pontos de cada parte (antes do prazo, no dia, atrasadas, sem retrabalho, radar) */
  pAntes: number; pNoDia: number; pAtrasadas: number; pSemRetrabalho: number; pRadar: number;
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
    let pAntes = 0, pNoDia = 0, pAtrasadas = 0, pSemRetrabalho = 0;
    for (const i of meus) {
      const t = pontosDe(mes, i.peso), u = unidades(mes, i), s = situacao(i);
      if (s === 'antes') pAntes += t.antes * u; else if (s === 'prazo') pNoDia += t.noDia * u; else pAtrasadas += t.atrasada * u;
      if (!i.retrabalho) pSemRetrabalho += t.semRetrabalho * u;
    }
    const pRadar = radar ? radar * PONTOS.radar : 0;
    const bruto = pAntes + pNoDia + pAtrasadas + pSemRetrabalho + pRadar;
    return {
      id: p.id, nome: p.nome, foto: p.foto ?? null, total: Math.max(0, bruto), entregas: meus.length,
      noPrazoN: antes + noDia, antes, noDia, atrasadas, semRetrabalho, radar, posicao: 0, elegivel: meus.length >= MIN_ENTREGAS,
      pAntes, pNoDia, pAtrasadas, pSemRetrabalho, pRadar,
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
/** Quanto a demanda valeu (no mês do prazo dela). */
export const valor = (d: Detalhe) => {
  const mes = d.due.slice(0, 7), t = pontosDe(mes, d.peso);
  return ((d.sit === 'antes' ? t.antes : d.sit === 'prazo' ? t.noDia : t.atrasada) + (d.retrabalho ? 0 : t.semRetrabalho)) * unidades(mes, d);
};
export type Detalhe = RankItem & { sit: DetalheSit };

/** Como a pessoa fez os pontos: só as demandas que pontuaram (mais recentes primeiro). */
export function detalhar(p: RankPessoa, itens: RankItem[], mes: string, _hoje?: string): Detalhe[] {
  return pontuam(itens, p.id, mes)
    .map((i): Detalhe => ({ ...i, sit: situacao(i) }))
    .sort((a, b) => b.entregue!.localeCompare(a.entregue!));
}
