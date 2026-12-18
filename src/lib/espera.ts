/* "Aguardando retorno": tipos e textos compartilhados (a busca fica em espera-server.ts). */

export type EsperaTabela = 'tarefas' | 'design_pedidos' | 'roteiro_pedidos' | 'alteracao_etapas';

/** Chave da demanda como no cartão (alvo): tarefa:id, design:id, roteiro:id, alteracao:id-da-alteração. */
export const TABELA: Record<string, EsperaTabela> = { tarefa: 'tarefas', design: 'design_pedidos', roteiro: 'roteiro_pedidos', alteracao: 'alteracao_etapas' };

/** Uma demanda aberta da pessoa. de = de quem espera retorno (null: não está esperando). */
export type Espera = { de: string | null; desde: string | null; cobrado: string | null; titulo: string; cliente: string };
export type Esperas = Record<string, Espera>;

/** Dias corridos desde que começou a esperar. */
export function diasEsperando(desde: string | null, today: string) {
  if (!desde) return 0;
  return Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400e3));
}

export function textoEspera(e: Espera, today: string) {
  const n = diasEsperando(e.desde, today);
  return `Aguardando ${e.de}${n ? ` · há ${n === 1 ? '1 dia' : `${n} dias`}` : ' · desde hoje'}`;
}
