/*
 * Demandas de design: a Renata entrega um texto (no Google Docs, fora do Aprova) e encaminha
 * para a designer criar a arte. No Aprova só ficam os links: o do Doc e o da arte (Canva/Drive).
 */
import { addDays, isoWeekday, nextWorkday, worksOn } from './alteracoes';
import type { PostFormat } from './types';

export type DesignStatus = 'aguardando' | 'fazendo' | 'revisao' | 'entregue' | 'cancelado';
export type DesignFormato = 'feed' | 'carrossel' | 'capa_reels' | 'story' | 'video';

export const FORMATOS: Record<DesignFormato, { label: string; post: PostFormat }> = {
  feed: { label: 'Feed', post: 'arte' },
  carrossel: { label: 'Carrossel', post: 'carrossel' },
  capa_reels: { label: 'Capa de reels', post: 'arte' },
  story: { label: 'Story', post: 'stories' },
  /** edição de vídeo pela designer (ex.: Brenda), pelo mesmo fluxo das artes */
  video: { label: 'Edição de vídeo', post: 'reels' },
};
export const FORMATO_KEYS = Object.keys(FORMATOS) as DesignFormato[];
export const formatoOf = (f: string | null | undefined): DesignFormato => (f && f in FORMATOS ? (f as DesignFormato) : 'feed');
/** Todos os formatos pedidos (pedidos antigos têm só `formato`). Sempre na ordem da lista. */
export function formatosDe(d: { formato?: string | null; formatos?: string[] | null }): DesignFormato[] {
  const l = (d.formatos ?? []).filter((f): f is DesignFormato => f in FORMATOS);
  const list = l.length ? l : [formatoOf(d.formato)];
  return FORMATO_KEYS.filter((k) => list.includes(k));
}
/** "Feed + Story" */
export const formatosLabel = (d: { formato?: string | null; formatos?: string[] | null }) => formatosDe(d).map((k) => FORMATOS[k].label).join(' + ');
/** Valida a lista vinda do formulário (sem repetidos, só formatos conhecidos). */
export const limparFormatos = (v: unknown): DesignFormato[] =>
  Array.isArray(v) ? FORMATO_KEYS.filter((k) => v.includes(k)) : [];

export const DESIGN_STATUS: Record<DesignStatus, string> = {
  aguardando: 'Aguardando', fazendo: 'Fazendo', revisao: 'Revisão', entregue: 'Entregue', cancelado: 'Cancelado',
};

/** Dias úteis entre o prazo da arte e a publicação (conferir + cliente aprovar). */
export const FOLGA_PUBLICACAO = 3;

/** Legenda que sai sozinha quando a edição de vídeo for entregue (legenda_id: o pedido criado). */
export type DepoisLegenda = { profile_id: string; assignee_name: string; due_date: string; urgente?: boolean; legenda_id: string | null };

export interface DesignPedido {
  /** nome que quem pediu deu (opcional) */
  nome?: string;
  id: string;
  pedido_id: string | null;
  client_id: string | null;
  doc_url: string;
  profile_id: string | null;
  designer_name: string;
  formato: DesignFormato;
  /** todos os formatos pedidos (feed, story…) */
  formatos?: string[];
  publish_date: string | null;
  due_date: string | null;
  referencias: string;
  observacoes: string;
  status: DesignStatus;
  arte_url: string;
  entrega_note: string;
  back_note: string;
  post_id: string | null;
  /** passada para outra designer continuar: a demanda nova */
  passado_para?: string | null;
  /** edição automática: quando o vídeo for entregue, a legenda vai sozinha para esta pessoa */
  depois?: DepoisLegenda | null;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  delivered_at: string | null;
  done_at: string | null;
  clients?: { id: string; name: string; logo_url: string | null } | null;
  /** título da demanda de texto de origem */
  origem?: string;
}

export type Designer = { id: string; name: string; nickname: string; days: number[]; hours: string };

/** "Brenda · ter, qua e qui" para os botões de escolha */
export const designerName = (d: { name: string; nickname?: string | null }) =>
  (d.nickname || '').trim() || d.name.trim().split(/\s+/)[0] || 'Design';

/** Quem vem marcada por padrão: a Brenda (ou a primeira da lista). */
export const defaultDesigner = (list: Designer[]) =>
  list.find((d) => /^brenda\b/i.test(d.name.trim())) ?? list[0] ?? null;

/** Volta `n` dias úteis (segunda a sexta). */
function minusWorkdays(ymd: string, n: number) {
  let d = ymd;
  for (let k = 0; k < n;) { d = addDays(d, -1); if (isoWeekday(d) <= 5) k++; }
  return d;
}

/**
 * Prazo sugerido: o último dia de entrega da designer que deixa {@link FOLGA_PUBLICACAO} dias úteis
 * antes da publicação, nunca antes do próximo dia de entrega dela. Sem data de publicação, o próximo
 * dia de entrega. `tight` = não coube a folga (prazo apertado para a publicação).
 */
export function suggestDesignDue(days: number[], today: string, publish: string | null, full: (ymd: string) => boolean = () => false): { due: string; tight: boolean } {
  // próximo dia de entrega que ainda não está no limite de demandas da designer
  let first = nextWorkday(days, today);
  for (let i = 0; i < 30 && full(first); i++) first = nextWorkday(days, first);
  if (!publish) return { due: first, tight: false };
  let d = minusWorkdays(publish, FOLGA_PUBLICACAO);
  for (let i = 0; i < 31 && d >= first; i++, d = addDays(d, -1)) if (worksOn(days, d) && !full(d)) return { due: d, tight: false };
  return { due: first, tight: true };
}

/** O prazo escolhido deixa a folga antes da publicação? */
export const isTight = (due: string, publish: string | null) => !!publish && due > minusWorkdays(publish, FOLGA_PUBLICACAO);

/** Título curto: "Valéria · Carrossel · publica 12/12" */
export function designTitle(d: Pick<DesignPedido, 'formato' | 'publish_date'> & { nome?: string | null; formatos?: string[] | null; clients?: { name: string } | null }) {
  const pub = d.publish_date ? `publica ${d.publish_date.slice(8, 10)}/${d.publish_date.slice(5, 7)}` : '';
  return [d.clients?.name ?? 'Cliente', d.nome?.trim() || formatosLabel(d), pub].filter(Boolean).join(' · ');
}
