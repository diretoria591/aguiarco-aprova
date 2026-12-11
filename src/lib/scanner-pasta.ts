import 'server-only';
import { listFolderEntries } from './drive';
import { isVideoName, type ScanFile, type ScanPost } from './scanner';
import type { PostFormat } from './types';

/**
 * Scanner por pasta numerada (clientes com aprovação pela Aguiar&Co, ex.: JAH).
 * Pasta principal → uma subpasta por post (001, 002, "224. Arte tráfego pago"…).
 * Dentro de cada uma, a arte final fica em "Entrega" (o "Layout" e os MOCKUPs ficam de fora).
 * Se os arquivos da Entrega têm a data no nome (05_12.png), cada data vira um post com essa data.
 * Sem data no nome, o post vem sem data e sem legenda: quem cadastra preenche na revisão.
 */
const MAX_POSTS = 40;
type Entry = { id: string; name: string; folder: boolean };
const numSort = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' });
const mediaName = (n: string) => /\.(png|jpe?g|webp|gif|heic|heif|mp4|mov|m4v|webm|pdf)$/i.test(n);
const DATE_NAME = /^(\d{1,2})[_.\-](\d{1,2})(?![\d])/;

function formatOf(media: ScanFile[]): PostFormat {
  if (media.some((m) => isVideoName(m.name))) return 'reels';
  return media.length > 1 ? 'carrossel' : 'arte';
}

/** Ano da data dd/mm: a mais perto de hoje (dezembro lendo janeiro = ano que vem). */
function isoOf(day: number, month: number, now: Date): string {
  let y = now.getFullYear();
  if (month < now.getMonth() + 1 - 6) y++;
  else if (month > now.getMonth() + 1 + 6) y--;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export async function lerPastaNumerada(rootId: string, now = new Date()): Promise<{ title: string; posts: ScanPost[]; files: ScanFile[] } | null> {
  const root = await listFolderEntries(rootId);
  if (!root) return null;
  const pastas = root.entries.filter((e) => e.folder).sort(numSort).slice(0, MAX_POSTS);
  const posts: ScanPost[] = [];
  const files: ScanFile[] = [];

  await Promise.all(pastas.map(async (p, i) => {
    const inner = await listFolderEntries(p.id).catch(() => null);
    const base = (k: string, date: string, all: ScanFile[], title: string, extra: Partial<ScanPost> = {}): ScanPost => {
      const format = formatOf(all);
      // Reels: a imagem "capa" vira a capa do vídeo
      const cover = format === 'reels' ? all.find((f) => !isVideoName(f.name) && /capa|cover|thumb/i.test(f.name)) ?? null : null;
      const media = cover ? all.filter((f) => f !== cover) : all;
      return {
        key: k, date, format, formatText: '', title, caption: '', media, cover, coverOptions: [],
        state: media.length ? 'ok' : 'raw', why: media.length ? '' : 'Pasta sem arquivo final', flags: [], docStatus: '', ...extra,
        // ordem da pasta (para manter 001, 002… na lista)
        ...({ ordem: i } as object),
      };
    };
    if (!inner) {
      posts.push(base(p.id, '', [], p.name, { why: 'Não consegui abrir a pasta (precisa estar aberta para quem tem o link)' }));
      return;
    }
    const entrega = inner.entries.find((e) => e.folder && /entrega|final/i.test(e.name));
    let arquivos: Entry[] = inner.entries.filter((e) => !e.folder);
    if (entrega) arquivos = (await listFolderEntries(entrega.id).catch(() => null))?.entries.filter((e) => !e.folder) ?? [];
    arquivos = arquivos.filter((e) => mediaName(e.name) && !/mock ?up/i.test(e.name)).sort(numSort);
    const scan = arquivos.map((e) => ({ id: e.id, name: e.name }));
    scan.forEach((f) => { if (!files.some((x) => x.id === f.id)) files.push(f); });

    // arquivos com data no nome: um post por data
    const comData = scan.filter((f) => DATE_NAME.test(f.name));
    if (comData.length && comData.length === scan.length) {
      const porData = new Map<string, ScanFile[]>();
      for (const f of comData) {
        const m = f.name.match(DATE_NAME)!;
        const iso = isoOf(Number(m[1]), Number(m[2]), now);
        porData.set(iso, [...(porData.get(iso) ?? []), f]);
      }
      for (const [iso, media] of porData) posts.push(base(`${p.id}-${iso}`, iso, media, `${p.name} · ${iso.slice(8, 10)}/${iso.slice(5, 7)}`));
      return;
    }
    posts.push(base(p.id, '', scan, p.name, scan.length ? { flags: ['Coloque a data e a legenda antes de enviar.'] } : {}));
  }));

  const ordem = (x: ScanPost) => (x as unknown as { ordem: number }).ordem;
  posts.sort((a, b) => ordem(a) - ordem(b) || a.date.localeCompare(b.date));
  return { title: root.title || 'Pasta do Drive', posts, files };
}
