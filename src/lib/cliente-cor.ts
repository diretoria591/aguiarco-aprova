/*
 * Cor fixa de cada cliente, para reconhecer de longe nas listas de demandas.
 * A cor fica guardada no cliente (clients.cor = posição nesta paleta): cada cliente tem a sua.
 * Sem cor guardada (ex.: cliente que não está cadastrado), a cor sai do nome.
 */
export type CorCliente = { bar: string; bg: string; fg: string };

export const PALETA: CorCliente[] = [
  { bar: '#D9A27E', bg: '#F7E9DF', fg: '#8A4E2B' }, // terracota
  { bar: '#8FB39A', bg: '#E5F0E8', fg: '#2F6B44' }, // sálvia
  { bar: '#8EAFD0', bg: '#E4EDF6', fg: '#2F5880' }, // azul
  { bar: '#B9A2D4', bg: '#EEE8F6', fg: '#5B3E9B' }, // lavanda
  { bar: '#E0A3B3', bg: '#F8E6EB', fg: '#97425A' }, // rosa
  { bar: '#D8C07A', bg: '#F6F0DC', fg: '#7A6420' }, // mostarda
  { bar: '#82BDBA', bg: '#E2F2F1', fg: '#2B6B68' }, // água
  { bar: '#C9A58C', bg: '#F2E9E2', fg: '#7A5A47' }, // caramelo
  { bar: '#E3B27E', bg: '#FBEEDF', fg: '#8F5A1E' }, // pêssego
  { bar: '#A3A8C9', bg: '#EBECF5', fg: '#454B80' }, // ardósia
  { bar: '#A9C47F', bg: '#ECF3E1', fg: '#4D6B22' }, // oliva
  { bar: '#E39A8F', bg: '#FAE5E2', fg: '#9A3B2E' }, // coral
  { bar: '#7FB0C9', bg: '#E1EFF6', fg: '#225C7A' }, // petróleo
  { bar: '#C79BC2', bg: '#F4E7F2', fg: '#7D3F76' }, // ameixa
];

/** Clientes da Europa: dourado em tudo (e prioridade, por causa do fuso). No mapa de cores vêm como EUROPA. */
export const EUROPA = -1;
export const OURO: CorCliente = { bar: '#C9A227', bg: '#FBF1CC', fg: '#7A5C00' };

export const normNome = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Mapa nome do cliente (sem acento, minúsculo) → posição na paleta. */
export type CoresClientes = Record<string, number>;

export function corCliente(nome: string | null | undefined, cores?: CoresClientes): CorCliente {
  const n = normNome(nome);
  if (!n) return { bar: '#D6D1CC', bg: '#F0EDEA', fg: '#555250' };
  const fixa = cores?.[n];
  if (fixa === EUROPA) return OURO;
  if (fixa != null) return PALETA[fixa % PALETA.length];
  let h = 0;
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  return PALETA[h % PALETA.length];
}

/** Estilo do card: faixa colorida na lateral (classe "cli-cor"). */
export const cardCor = (nome: string | null | undefined, cores?: CoresClientes) => ({ ['--cli' as string]: corCliente(nome, cores).bar });

/** Cliente da Europa (dourado e prioridade). */
export const ehEuropa = (nome: string | null | undefined, cores?: CoresClientes) => cores?.[normNome(nome)] === EUROPA;
