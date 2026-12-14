/* Relatório mensal por cliente: números do Aprova + textos e métricas preenchidos pela equipe. */
import { monthOf } from './format';
import { DEFAULT_REVISION_LIMIT, roundMap } from './rounds';
import type { Comment, PostFormat, PostStatus } from './types';

export type RelatorioStatus = 'rascunho' | 'pronto';
/** Marcação da estrategista: performou bem ou não performou. */
export type PostMark = 'top' | 'low';

export interface Relatorio {
  id: string;
  client_id: string;
  ref_month: string;
  status: RelatorioStatus;
  summary: string;
  highlights: string;
  next_steps: string;
  strategy: string;
  low_text: string;
  post_marks: Record<string, PostMark>;
  /** Google Slides gerado a partir do relatório pronto. */
  slides_url: string;
  slides_at: string | null;
  /** reunião com o cliente para apresentar o relatório (marcada por quem) */
  reuniao_marcada_em?: string | null;
  reuniao_marcada_por?: string | null;
  /** Quem preencheu os números do Instagram (tela Números). */
  metrics_by: string;
  metrics_at: string | null;
  metrics: Partial<Record<MetricKey, string>>;
  reviewed_by: string;
  reviewed_at: string | null;
  updated_at: string;
}

/** Números do Instagram digitados pela equipe (até a API da Meta entrar). */
export const METRICS = [
  { key: 'seguidores', label: 'Seguidores no fim do mês' },
  { key: 'novos_seguidores', label: 'Novos seguidores' },
  { key: 'alcance', label: 'Contas alcançadas' },
  { key: 'visualizacoes', label: 'Visualizações' },
  { key: 'interacoes', label: 'Interações' },
  { key: 'visitas_perfil', label: 'Visitas ao perfil' },
  { key: 'cliques_link', label: 'Cliques no link' },
] as const;
export type MetricKey = (typeof METRICS)[number]['key'];

/** Lê o número como a equipe digita: "12.345", "1,2 mil", "3k", "1,5 mi". */
export function parseMetric(v: string | undefined): number | null {
  const s = (v ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  const mult = /(mi|m)$/.test(s) && !/mil$/.test(s) ? 1e6 : /(mil|k)$/.test(s) ? 1e3 : 1;
  let n = s.replace(/(mil|mi|k|m)$/, '');
  // "12.345" é milhar; "1,5" é decimal
  n = /,/.test(n) ? n.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(n) ? n.replace(/\./g, '') : n;
  const x = Number(n.replace(/[^\d.-]/g, ''));
  return Number.isFinite(x) && n.replace(/[^\d]/g, '') !== '' ? x * mult : null;
}

/** Variação mês a mês: "+12%", "−3%", "0%" (null se faltar um dos meses). */
export function variacao(cur: string | undefined, prev: string | undefined): { label: string; tone: 'up' | 'down' | 'flat' } | null {
  const a = parseMetric(cur), b = parseMetric(prev);
  if (a == null || b == null || b === 0) return null;
  const pct = ((a - b) / b) * 100;
  const r = Math.abs(pct) < 10 ? Math.round(pct * 10) / 10 : Math.round(pct);
  if (r === 0) return { label: '0%', tone: 'flat' };
  return { label: `${r > 0 ? '+' : '−'}${String(Math.abs(r)).replace('.', ',')}%`, tone: r > 0 ? 'up' : 'down' };
}

export type ReportPost = {
  id: string; title: string; caption: string; format: PostFormat; status: PostStatus;
  scheduled_date: string | null; scheduled_at: string | null; sent_at: string; created_at: string;
  approved_at: string | null;
  post_media: { file_url: string; file_type: string; order_index: number }[];
  comments: Pick<Comment, 'id' | 'author_role' | 'kind' | 'agency_error' | 'created_at'>[];
  /** Publicado fora do Aprova (ex.: Aprova Job): entra no relatório, mas não nas contas de aprovação. */
  external?: { source: string; format_label: string };
};

/** Post de outra plataforma (tabela posts_externos). */
export type ExternalPost = {
  id: string; publish_date: string; title: string; caption: string; format: string;
  format_label: string; image_url: string; approved_on: string | null; source: string;
};
export const EXTERNAL_SELECT = 'id,publish_date,title,caption,format,format_label,image_url,approved_on,source';

export function externalToReportPost(e: ExternalPost): ReportPost {
  const at = `${e.publish_date}T12:00:00Z`;
  return {
    id: e.id, title: e.title, caption: e.caption, format: e.format as PostFormat, status: 'approved',
    scheduled_date: e.publish_date, scheduled_at: at, sent_at: at, created_at: at, approved_at: null,
    post_media: e.image_url ? [{ file_url: e.image_url, file_type: 'image/external', order_index: 0 }] : [],
    comments: [],
    external: { source: e.source, format_label: e.format_label },
  };
}

/** Rótulo do formato, inclusive dos posts de fora ("outro"). */
export const formatLabel = (p: ReportPost, types: Record<string, { label: string }>) =>
  types[p.format]?.label ?? (p.external?.format_label || 'Post');

/** Primeiro e último dia (AAAA-MM-DD) de um mês AAAA-MM, para filtrar datas. */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return [`${month}-01`, `${next}-01`];
}

export const REPORT_POST_SELECT =
  'id,title,caption,format,status,scheduled_date,scheduled_at,sent_at,created_at,approved_at,' +
  'post_media(file_url,file_type,order_index), comments(id,author_role,kind,agency_error,created_at)';

/** Mês do conteúdo: data de publicação planejada, ou o envio se não tiver data. */
export const reportMonth = (p: { scheduled_date: string | null; sent_at: string }) =>
  p.scheduled_date ? p.scheduled_date.slice(0, 7) : monthOf(p.sent_at);

export function coverOf(p: ReportPost): string | null {
  const m = [...p.post_media].sort((a, b) => a.order_index - b.order_index)
    .find((x) => x.file_type.startsWith('cover/image/') || x.file_type.startsWith('image/'));
  return m?.file_url ?? null;
}

export type ReportStats = {
  total: number;
  published: number;
  waitingSchedule: number;
  inProgress: number;
  rejected: number;
  byFormat: { format: PostFormat; n: number }[];
  /** Posts publicados por outra plataforma (já somados em published). */
  external: number;
  firstTry: number;
  approved: number;
  roundsUsed: number;
  extraRounds: number;
  /** Horas médias entre o envio e a aprovação. */
  avgApprovalHours: number | null;
};

const DIARIOS = new Set<string>(['stories', 'destaque']);

export function reportStats(posts: ReportPost[], revisionLimit?: number | null): ReportStats {
  const limit = revisionLimit ?? DEFAULT_REVISION_LIMIT;
  const external = posts.filter((p) => p.external);
  const all = posts;
  posts = posts.filter((p) => !p.external);
  const approved = posts.filter((p) => p.status === 'approved');
  const fmt = new Map<PostFormat, number>();
  [...approved, ...external].forEach((p) => fmt.set(p.format, (fmt.get(p.format) ?? 0) + 1));
  let roundsUsed = 0, extraRounds = 0, firstTry = 0;
  for (const p of posts) {
    const sorted = [...p.comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const rounds = [...roundMap(sorted as Comment[], limit).values()].filter((r) => !r.free);
    roundsUsed += rounds.length;
    extraRounds += rounds.filter((r) => r.extra).length;
    if (p.status === 'approved' && !rounds.length) firstTry++;
  }
  const times = approved.filter((p) => p.approved_at)
    .map((p) => (Date.parse(p.approved_at!) - Date.parse(p.created_at)) / 3600e3)
    .filter((h) => h >= 0);
  return {
    total: all.length,
    // a quantidade do contrato é de feed: stories e destaques (diários) ficam só na lista por formato
    published: approved.filter((p) => p.scheduled_at && !DIARIOS.has(p.format)).length + external.filter((p) => !DIARIOS.has(p.format)).length,
    external: external.length,
    waitingSchedule: approved.filter((p) => !p.scheduled_at).length,
    inProgress: posts.filter((p) => p.status === 'pending' || p.status === 'adjustment_requested' || p.status === 'interno').length,
    rejected: posts.filter((p) => p.status === 'rejected').length,
    byFormat: [...fmt.entries()].map(([format, n]) => ({ format, n })).sort((a, b) => b.n - a.n),
    firstTry,
    approved: approved.length,
    roundsUsed,
    extraRounds,
    avgApprovalHours: times.length ? times.reduce((s, h) => s + h, 0) / times.length : null,
  };
}

export function fmtHours(h: number | null): string {
  if (h === null) return '—';
  if (h < 1) return 'menos de 1 h';
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} dias`;
}
