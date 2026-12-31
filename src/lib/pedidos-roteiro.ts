import type { DataSazonal } from './datas-sazonais';
/*
 * Pedidos de texto (roteiro de vídeo, copy, legenda, texto): Kim/João pedem para a equipe
 * (revisam e enviam ao cliente) e as meninas pedem umas para as outras (volta para quem pediu).
 */
import { addMonths, monthLabel } from './format';

export type PedidoStatus = 'fazendo' | 'revisao' | 'enviado' | 'concluido' | 'cancelado';
export type PedidoTipo = 'roteiro' | 'copy' | 'legenda' | 'texto' | 'stories';

export const TIPOS: Record<PedidoTipo, { label: string; one: string; many: string; item: string; hint: string }> = {
  roteiro: { label: 'Roteiro de vídeo', one: 'roteiro', many: 'roteiros', item: 'Roteiro', hint: 'Gancho:\nDesenvolvimento:\nCTA:' },
  copy: { label: 'Copy', one: 'copy', many: 'copies', item: 'Copy', hint: 'Texto da arte, do anúncio ou da página' },
  legenda: { label: 'Legenda', one: 'legenda', many: 'legendas', item: 'Legenda', hint: 'Legenda do post, com CTA e hashtags' },
  texto: { label: 'Texto', one: 'texto', many: 'textos', item: 'Texto', hint: 'Texto pedido' },
  // feito no Google Docs, fora do Aprova: aqui só vai o link do Doc
  stories: { label: 'Direcionamento de Stories', one: 'direcionamento', many: 'direcionamentos', item: 'Direcionamento', hint: 'Link do Google Doc' },
};
/** Tipos entregues só pelo link do Google Doc (sem texto dentro do Aprova). */
export const soDoc = (t: string | null | undefined) => tipoOf(t) === 'stories';
export const TIPO_KEYS = Object.keys(TIPOS) as PedidoTipo[];
export const tipoOf = (t: string | null | undefined): PedidoTipo => (t && t in TIPOS ? (t as PedidoTipo) : 'roteiro');
/** "3 roteiros", "1 legenda" */
export const qtdTipo = (n: number, t: string | null | undefined) => `${n} ${n === 1 ? TIPOS[tipoOf(t)].one : TIPOS[tipoOf(t)].many}`;
export type RoteiroItem = { title: string; content: string };

/** Esteira: quem entrega depois do texto (a arte é criada sozinha quando o texto é entregue). */
export type DepoisDesign = {
  profile_id: string; designer_name: string; formatos: string[]; publish_date: string; due_date: string;
  observacoes: string; urgente?: boolean;
  /** a arte já foi criada (texto entregue) */
  design_id?: string | null;
};

export interface PedidoRoteiro {
  /** esteira: depois do texto, vai para design */
  depois?: DepoisDesign | null;
  /** nome que quem pediu deu (opcional) */
  nome?: string;
  id: string;
  client_id: string | null;
  tipo: PedidoTipo;
  material: string;
  peer: boolean;
  created_by: string | null;
  done_at: string | null;
  profile_id: string | null;
  assignee_name: string;
  ref_month: string;
  quantidade: number;
  briefing: string;
  due_date: string | null;
  fixo_id: string | null;
  status: PedidoStatus;
  itens: RoteiroItem[];
  doc_url: string;
  entrega_note: string;
  delivered_at: string | null;
  back_note: string;
  /** cada ajuste pedido e cada entrega, em ordem */
  historico?: HistoricoItem[] | null;
  created_by_name: string;
  created_at: string;
  sent_at: string | null;
  sent_by: string;
  post_ids: string[];
  /** direcionamento de stories: objetivo, período da sequência e material/links */
  objetivo?: string;
  periodo_inicio?: string | null;
  periodo_fim?: string | null;
  links?: string;
  /** legenda pedida a partir de um texto entregue (o texto de origem) */
  origem_id?: string | null;
  clients?: { id: string; name: string; contact_name?: string | null; logo_url: string | null; roteiro_entrega?: string | null; pais?: string | null; segment?: string | null } | null;
  /** o que o planejamento estratégico prometeu ao cliente neste mês (lembrete na demanda) */
  plano?: PlanoMes | null;
  /** datas sazonais do mês e dos próximos 2 meses (para já gravar), com as campanhas do cliente nesses meses */
  sazonais?: { mes: DataSazonal[]; pais: string; adiante: { ref: string; datas: DataSazonal[]; campanhas: string[] }[] } | null;
}

/** Um mês do planejamento estratégico do cliente (tabela planejamento_meses). */
export type PlanoMes = {
  client_id: string; ref_month: string; tema: string; objetivo: string; datas: string;
  campanhas: string; acoes: string; quadros: string; fonte_nome: string; fonte_url: string;
  /** o que o cliente avisou no briefing para este mês (datas, eventos, viagens, avisos fixos) */
  briefing?: string;
};

export interface RoteiroFixo {
  id: string;
  client_id: string;
  profile_id: string;
  quantidade: number;
  due_day: number;
  briefing: string;
  active: boolean;
}

export type Writer = { id: string; name: string; nickname: string; days: number[]; hours: string };
export const writerName = (w: { name: string; nickname?: string | null }) =>
  (w.nickname || '').trim() || w.name.trim().split(/\s+/)[0] || 'Equipe';

/**
 * Demanda fixa do mês `month` (o mês em que estamos): os roteiros são do mês seguinte
 * (o que vai ao ar) e o prazo é o dia combinado do mês atual.
 */
export function fixoPeriod(month: string, dueDay: number) {
  const day = String(Math.min(Math.max(dueDay, 1), 28)).padStart(2, '0');
  return { ref_month: addMonths(month, 1), due_date: `${month}-${day}` };
}

/** Roteiros entregues com conteúdo (título ou texto). */
export const filledItems = (itens: RoteiroItem[] | null | undefined) =>
  (itens ?? []).filter((i) => i.title.trim() || i.content.trim());

const URL_RE = /https?:\/\//i;
/** O "material" é um link (ex.: post de referência)? */
export const materialEhLink = (m: string | null | undefined) => URL_RE.test((m ?? '').trim());

/** "01/12 a 07/12" (período da sequência de stories) */
export function periodoLabel(ini: string | null | undefined, fim: string | null | undefined) {
  const d = (x: string) => `${x.slice(8, 10)}/${x.slice(5, 7)}`;
  if (ini && fim) return ini === fim ? d(ini) : `${d(ini)} a ${d(fim)}`;
  return ini ? `a partir de ${d(ini)}` : fim ? `até ${d(fim)}` : '';
}

/** "Valéria · 3 legendas · carrossel de Natal" (roteiro mostra o mês; stories, o período) */
/**
 * Roteiro autônomo (quem escreve envia direto para o cliente aprovar): DESLIGADO a pedido da Kim (dez/2026),
 * porque não estava funcionando. Roteiro volta a passar pela conferência da Kim ou do João.
 * Para religar: ROTEIRO_AUTONOMO = true.
 */
export const ROTEIRO_AUTONOMO = false;
export const AUTONOMO_DESDE = '2027-01';
export function roteiroAutonomo(p: { tipo: string; ref_month?: string | null }) {
  return ROTEIRO_AUTONOMO && tipoOf(p.tipo) === 'roteiro' && (p.ref_month ?? '') >= AUTONOMO_DESDE;
}

export function pedidoTitle(p: Pick<PedidoRoteiro, 'tipo' | 'quantidade' | 'ref_month' | 'material'> & { nome?: string | null; periodo_inicio?: string | null; periodo_fim?: string | null; clients?: { name: string } | null }) {
  const t = tipoOf(p.tipo);
  if (p.nome?.trim()) return [p.clients?.name ?? (t === 'roteiro' || t === 'stories' ? 'Cliente' : 'Interno'), p.nome.trim()].join(' · ');
  return [
    p.clients?.name ?? (t === 'roteiro' || t === 'stories' ? 'Cliente' : 'Interno'),
    t === 'roteiro' ? `${qtdTipo(p.quantidade, t)} de ${monthLabel(p.ref_month)}`
      : t === 'stories' ? `${TIPOS.stories.one} de ${monthLabel(p.ref_month)}` : qtdTipo(p.quantidade, t),
    t === 'stories' ? periodoLabel(p.periodo_inicio, p.periodo_fim) : '',
    // link no "material" não entra no título (aparece como link na demanda)
    URL_RE.test(p.material.trim()) ? '' : p.material.trim(),
  ].filter(Boolean).join(' · ');
}

export type HistoricoItem = { tipo: 'ajuste' | 'entrega'; quem: string; texto: string; em: string | null };

/** Calendários de conteúdo a partir deste mês: entregue sem legenda, a legenda vira demanda da Duda (pedido da Kim, 31/12). */
export const LEGENDA_DUDA_DESDE = '2027-02';
/** Na entrega do calendário, o Aprova pergunta se as legendas foram escritas. */
export const perguntaLegenda = (p: { nome?: string | null; tipo?: string | null; ref_month?: string | null; due_date?: string | null }) =>
  tipoOf(p.tipo) === 'texto' && /calend[aá]rio/i.test(p.nome ?? '') && (p.ref_month || p.due_date?.slice(0, 7) || '') >= LEGENDA_DUDA_DESDE;
