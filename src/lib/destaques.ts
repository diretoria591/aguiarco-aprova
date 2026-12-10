/**
 * Scanner de destaques: monta os destaques a partir de uma pasta do Drive.
 *
 * Estrutura esperada (é como a equipe já organiza):
 *   Destaques/                 ← link colado
 *     Bastidores/              ← 1 pasta = 1 destaque (nome = título)
 *       1.jpg, 2.mov, 3.jpg    ← stories, na ordem do número
 *       Bastidores.png         ← arquivo sem número = capa
 *
 * Texto entre parênteses no nome do story vira aviso na revisão
 * (ex.: "2 (aguardando cidade natal).jpg").
 *
 * Sem imports de runtime: dá para testar com `node` direto.
 */
import type { ScanFile } from './scanner';

export type DriveEntry = { id: string; name: string; folder: boolean };
/** O que o scanner monta: destaques (com capa) ou sequências de stories (com data, sem capa). */
export type ScanKind = 'destaque' | 'stories';
export const KIND_LABEL: Record<ScanKind, string> = { destaque: 'Destaque', stories: 'Stories' };
export type HighlightState = 'ok' | 'raw' | 'dup';
export type ScanHighlight = {
  key: string;
  folderId: string;
  /** nome da pasta, limpo (sem numeração na frente) */
  name: string;
  title: string;
  stories: ScanFile[];
  cover: ScanFile | null;
  /** outros arquivos sem número (podem ser a capa) */
  coverOptions: ScanFile[];
  state: HighlightState;
  why: string;
  /** avisos (story com observação, capa incerta…) */
  flags: string[];
  /** scanner por Docs: o roteiro escrito no doc para esse destaque */
  docText?: string;
  /** stories: data de postagem (AAAA-MM-DD) lida do nome da pasta ou do título no doc */
  date?: string | null;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Data no nome ("04/12 Bastidores", "Stories 04-12", "04.12.2026 – Lançamento").
 * O ano, quando não vem, é o mais perto de hoje. Devolve o resto do nome sem a data.
 */
export function dateIn(name: string, today = new Date()): { date: string | null; rest: string } {
  const m = name.match(/(?:^|[^\d])(\d{1,2})\s*[/.\-]\s*(\d{1,2})(?:\s*[/.\-]\s*(\d{4}|\d{2}))?(?!\d)/);
  if (!m) return { date: null, rest: name.trim() };
  const d = +m[1], mo = +m[2];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return { date: null, rest: name.trim() };
  let y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : today.getFullYear();
  if (!m[3]) {
    const cm = today.getMonth() + 1;
    if (mo - cm > 6) y -= 1;
    if (cm - mo > 6) y += 1;
  }
  const rest = name.replace(m[0].replace(/^[^\d]/, ''), ' ')
    .replace(/^\s*(?:stories|story)\b/i, ' ')
    .replace(/^[\s\-–—_.:|·]+|[\s\-–—_.:|·]+$/g, '')
    .replace(/\s{2,}/g, ' ').trim();
  return { date: `${y}-${pad2(mo)}-${pad2(d)}`, rest };
}

/** "2026-12-04" → "04/12" */
export const shortDate = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/** Título no Aprova: "Destaque · Bastidores" / "Stories 04/12 · Bastidores". */
export function scanTitle(kind: ScanKind, name: string, date?: string | null): string {
  if (kind === 'destaque') return `Destaque · ${name}`;
  if (!date) return `Stories · ${name}`;
  const n = name && name !== shortDate(date) ? ` · ${name}` : '';
  return `Stories ${shortDate(date)}${n}`;
}

/** Nome e data de uma sequência de stories a partir do nome da pasta ou do título no doc. */
export function storiesName(raw: string, today = new Date()): { name: string; date: string | null } {
  const { date, rest } = dateIn(raw, today);
  const name = cleanName(rest.replace(/^\s*(?:stories|story)\b\s*[-–—:·]?\s*/i, '')) || (date ? shortDate(date) : cleanName(raw));
  return { name, date };
}

const VIDEO_EXT = /\.(mp4|mov|m4v|avi|webm|mkv)$/i;
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const stripExt = (s: string) => s.replace(/\.[a-z0-9]{2,5}$/i, '');

/** Número do story no começo do nome ("2 (obs).jpg" → 2, "story 3.mp4" → 3). */
export function storyNumber(name: string): number | null {
  const m = stripExt(name).trim().match(/^(?:story|stories|st)?\s*[-_#]?\s*(\d{1,3})(?!\d)/i);
  return m ? Number(m[1]) : null;
}

/** Observação entre parênteses no nome do arquivo. */
export function noteOf(name: string): string {
  return stripExt(name).match(/\(([^)]+)\)/)?.[1]?.trim() ?? '';
}

/** Tira a numeração do começo do nome da pasta ("01 - Bastidores" → "Bastidores"). */
export function cleanName(name: string): string {
  return name.trim().replace(/^\d{1,3}\s*[-_.)]\s*/, '').trim() || name.trim();
}

const natural = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

export function buildHighlight(folder: { id: string; name: string }, entries: DriveEntry[], kind: ScanKind = 'destaque'): ScanHighlight {
  const isStories = kind === 'stories';
  const sn = isStories ? storiesName(folder.name) : null;
  const name = sn ? sn.name : cleanName(folder.name);
  const files = entries.filter((e) => !e.folder).map(({ id, name: n }) => ({ id, name: n.trim() }));
  const subfolders = entries.filter((e) => e.folder);
  const flags: string[] = [];

  const numbered = files.filter((f) => storyNumber(f.name) !== null)
    .sort((a, b) => storyNumber(a.name)! - storyNumber(b.name)! || natural(a.name, b.name));
  const loose = files.filter((f) => storyNumber(f.name) === null).sort((a, b) => natural(a.name, b.name));

  // capa: arquivo sem número que se chama "capa" ou tem o nome do destaque
  const isImage = (f: ScanFile) => !VIDEO_EXT.test(f.name);
  const looksCover = (f: ScanFile) => {
    const n = fold(stripExt(f.name));
    return /\bcapa\b|cover|icone|icon/.test(n) || n === fold(name) || n === fold(folder.name);
  };
  // stories não têm capa
  let cover = isStories ? null : loose.find((f) => isImage(f) && looksCover(f)) ?? null;
  let stories = numbered;
  let rest = loose.filter((f) => f !== cover);

  if (!numbered.length && rest.length) {
    // ninguém numerou: usa a ordem do nome e avisa
    stories = rest;
    rest = [];
    flags.push('Os stories não têm número: usei a ordem do nome dos arquivos. Confira a sequência.');
  } else if (!isStories && !cover && rest.length) {
    const imgs = rest.filter(isImage);
    if (imgs.length === 1) { cover = imgs[0]; rest = rest.filter((f) => f !== cover); }
  }
  if (rest.length) flags.push(`Arquivo sem número ficou de fora: ${rest.map((f) => f.name).join(', ')}`);
  if (!cover && !isStories) flags.push('Não achei a capa. Escolha a capa antes de enviar.');
  if (isStories && !sn?.date) flags.push('Não achei a data no nome da pasta (ex.: “04/12 Bastidores”). Escolha a data na edição, se quiser.');

  // números repetidos ou pulados
  const nums = numbered.map((f) => storyNumber(f.name)!);
  const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
  if (dup.length) flags.push(`Tem mais de um arquivo com o número ${Array.from(new Set(dup)).join(', ')}.`);
  const max = nums.length ? Math.max(...nums) : 0;
  const missing = Array.from({ length: max }, (_, i) => i + 1).filter((n) => !nums.includes(n));
  if (missing.length && missing.length <= 5) flags.push(`Falta o story ${missing.join(', ')} na sequência.`);

  stories.forEach((f, i) => {
    const note = noteOf(f.name);
    if (note) flags.push(`Story ${i + 1}: ${note}`);
  });
  if (subfolders.length) flags.push(`Subpasta não lida: ${subfolders.map((f) => f.name.trim()).join(', ')}`);

  const empty = !stories.length;
  return {
    key: folder.id,
    folderId: folder.id,
    name,
    title: scanTitle(kind, name, sn?.date),
    stories,
    cover,
    coverOptions: isStories ? [] : rest.filter(isImage),
    state: empty ? 'raw' : 'ok',
    why: empty ? 'Pasta sem stories' : `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}${cover ? ' + capa' : ''}`,
    flags,
    ...(isStories ? { date: sn?.date ?? null } : {}),
  };
}

/* ---------- Scanner por Google Docs ---------- */

/** Um destaque descrito no doc: título, pasta do Drive com os arquivos e o roteiro escrito. */
export type DocHighlight = { title: string; folderId: string | null; folderName: string; text: string };

const FOLDER_RE = /https?:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|open\?(?:[^)\s]*&)?id=|folderview\?(?:[^)\s]*&)?id=)([\w-]{10,})/;
const plain = (s: string) => s
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1')
  .replace(/[*_`#>]+/g, '')
  .replace(/\s+/g, ' ')
  .trim();
const DIVIDER = /^\s*([—–\-_*=]\s*){3,}\s*$/;

/**
 * Lê o Markdown do doc de destaques. Cada destaque é uma linha com número ("1. PROFISSIONAIS")
 * ou título, seguida (na mesma linha ou logo abaixo) do link da pasta do Drive com os stories.
 * O que vem depois, até o próximo destaque, é o roteiro (stories, CTA, direção da capa).
 */
export function parseDestaquesDoc(md: string, kind: ScanKind = 'destaque'): { title: string; highlights: DocHighlight[] } {
  const lines = md.replace(/\r/g, '').split('\n');
  let docTitle = '';
  const out: DocHighlight[] = [];
  let cur: (DocHighlight & { body: string[] }) | null = null;
  const close = () => {
    if (cur) out.push({ title: cur.title, folderId: cur.folderId, folderName: cur.folderName, text: cur.body.join('\n').replace(/\n{3,}/g, '\n\n').trim() });
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const txt = plain(raw);
    if (DIVIDER.test(raw) || (!txt && !FOLDER_RE.test(raw))) { if (cur && txt === '' && !DIVIDER.test(raw)) cur.body.push(''); continue; }
    const heading = /^\s*#{1,6}\s/.test(raw);
    const lead = raw.replace(/^\s*#{1,6}\s*/, '');
    // "1. HORÁRIOS" ou, nos stories, "04/12 – Bastidores" / "STORIES 04/12"
    const numbered = /^\s*(?:\*\*|__)?\s*\d{1,2}\s*[.)\-–]\s+\S/.test(lead)
      || (kind === 'stories' && /^\s*(?:\*\*|__)?\s*(?:(?:stories|story|dia)\s*[-–:]?\s*)?\d{1,2}\s*\/\s*\d{1,2}(?![\d])/i.test(lead));
    const link = raw.match(FOLDER_RE);
    const linkText = raw.match(/\[([^\]]*)\]\([^)]*drive\.google\.com[^)]*\)/)?.[1]?.trim() ?? '';
    // título do doc (primeiro cabeçalho sem número e sem link)
    if (!docTitle && !out.length && !cur && heading && !numbered && !link) { docTitle = txt; continue; }
    // seções gerais no fim ("DIREÇÃO GERAL DAS CAPAS") não são destaque
    if (heading && !numbered && !link && cur) { close(); continue; }
    if (numbered || (heading && link)) {
      close();
      let title = plain(raw.replace(/\[[^\]]*\]\([^)]*\)/g, '')).replace(/^\d{1,2}\s*[.)\-–]\s*/, '').trim();
      let folderId = link?.[1] ?? null;
      let folderName = linkText;
      // link da pasta na linha de baixo
      if (!folderId) {
        for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
          const m = lines[j].match(FOLDER_RE);
          if (m) { folderId = m[1]; folderName = lines[j].match(/\[([^\]]*)\]/)?.[1]?.trim() ?? ''; lines[j] = ''; break; }
          if (plain(lines[j])) break;
        }
      }
      if (!title) title = folderName || `Destaque ${out.length + 1}`;
      cur = { title, folderId, folderName, text: '', body: [] };
      continue;
    }
    if (cur) cur.body.push(txt);
  }
  close();
  return { title: docTitle, highlights: out };
}

/** Destaque com nome em maiúsculas vira "Profissionais Hi" (o resto fica como está). */
export function niceTitle(s: string): string {
  const t = s.trim();
  if (t !== t.toUpperCase()) return t;
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas', 'a', 'o', 'as', 'os', 'com', 'por', 'para']);
  return t.split(/\s+/).map((w, i) => {
    const low = w.toLowerCase();
    if (i > 0 && small.has(low)) return low;
    // sigla curta (HI, SPA…) fica como está
    if (w.length <= 2 && /^\p{Lu}+$/u.test(w)) return w;
    return low.charAt(0).toUpperCase() + low.slice(1);
  }).join(' ');
}

/** HTML exportado pelo Docs → Markdown simples (só o que o parser usa: títulos, links e parágrafos). */
export function docHtmlToMd(html: string): string {
  const body = html.replace(/[\s\S]*<body[^>]*>/i, '').replace(/<\/body>[\s\S]*/i, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const unq = (u: string) => {
    const m = u.replace(/&amp;/g, '&').match(/[?&]q=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : u.replace(/&amp;/g, '&');
  };
  return body
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, u, t) => `[${t.replace(/<[^>]+>/g, '')}](${unq(u)})`)
    .replace(/<h(\d)\b[^>]*>/gi, (_, n) => `\n${'#'.repeat(Number(n))} `)
    .replace(/<\/(p|h\d|li|div)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
