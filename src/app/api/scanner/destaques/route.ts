import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { DriveError, fetchDocHtml, fetchDocMarkdown, listFolderEntries } from '@/lib/drive';
import { docIdFromUrl, driveRef, type ScanFile } from '@/lib/scanner';
import { buildHighlight, cleanName, docHtmlToMd, niceTitle, parseDestaquesDoc, scanTitle, storiesName, type ScanHighlight, type ScanKind } from '@/lib/destaques';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_HIGHLIGHTS = 40;

/**
 * Scanner de destaques e de stories. Body: { clientId, url, kind? }. Não grava nada.
 * kind 'stories': cada pasta (ou item do doc) vira uma sequência de stories, sem capa, com a data do nome.
 * - Link de pasta do Drive: 1 subpasta = 1 destaque.
 * - Link do Google Docs: cada destaque do doc ("1. NOME" + link da pasta) vira um destaque,
 *   com os arquivos da pasta linkada e o roteiro do doc para conferir.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente.' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId ?? '');
  const kind: ScanKind = body.kind === 'stories' ? 'stories' : 'destaque';
  const docId = docIdFromUrl(String(body.url ?? ''));
  const ref = driveRef(String(body.url ?? ''));
  if (!docId && !ref?.folder) return NextResponse.json({ error: 'Cole o link de uma pasta do Google Drive (drive.google.com/drive/folders/…) ou de um Google Docs (docs.google.com/document/…).' }, { status: 400 });

  const { data: client } = await supabase.from('clients').select('id').eq('id', clientId).maybeSingle();
  if (!client) return NextResponse.json({ error: 'Cliente não encontrado.' }, { status: 404 });

  if (docId) return fromDoc(supabase, clientId, docId, kind);
  if (!ref) return NextResponse.json({ error: 'Link inválido.' }, { status: 400 });

  const fail = NextResponse.json({ error: 'O Aprova não conseguiu abrir a pasta. No Drive, clique em Compartilhar e deixe "Qualquer pessoa com o link" como Leitor.' }, { status: 422 });
  let root: Awaited<ReturnType<typeof listFolderEntries>>;
  try { root = await listFolderEntries(ref.id); } catch { return fail; }
  if (!root) return fail;

  const folders = root.entries.filter((e) => e.folder)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }))
    .slice(0, MAX_HIGHLIGHTS);
  let highlights: ScanHighlight[];
  const notes: string[] = [];
  if (folders.length) {
    // cada subpasta é um destaque
    highlights = await Promise.all(folders.map(async (f) => {
      const inner = await listFolderEntries(f.id).catch(() => null);
      if (!inner) {
        const h = buildHighlight(f, [], kind);
        return { ...h, state: 'raw' as const, why: 'Não consegui abrir a pasta', flags: ['A pasta precisa estar aberta para quem tem o link.'] };
      }
      return buildHighlight(f, inner.entries, kind);
    }));
    const loose = root.entries.filter((e) => !e.folder);
    if (loose.length) notes.push(`${loose.length} arquivo(s) solto(s) na pasta principal ficaram de fora (só as subpastas viram ${kind === 'stories' ? 'sequência de stories' : 'destaque'}).`);
  } else {
    // a pasta colada já é um destaque só
    highlights = [buildHighlight({ id: ref.id, name: root.title || (kind === 'stories' ? 'Stories' : 'Destaque') }, root.entries, kind)];
  }

  return finish(supabase, clientId, cleanName(root.title || (kind === 'stories' ? 'Stories' : 'Destaques')), highlights, notes, kind);
}

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Junta os arquivos lidos, marca o que já está no Aprova e responde. */
async function finish(supabase: Supa, clientId: string, title: string, highlights: ScanHighlight[], notes: string[], kind: ScanKind) {
  // todos os arquivos lidos, para trocar/adicionar na revisão
  const files: ScanFile[] = [];
  for (const h of highlights) for (const f of [...h.stories, ...(h.cover ? [h.cover] : []), ...h.coverOptions]) {
    if (!files.some((x) => x.id === f.id)) files.push(f);
  }

  // já existe no Aprova? (mesmo cliente, mesmo formato, mesmo título)
  const titles = highlights.map((h) => h.title);
  const { data: existing } = await supabase.from('posts').select('title, status')
    .eq('client_id', clientId).eq('format', kind).in('title', titles);
  for (const h of highlights) {
    const hit = (existing ?? []).find((e) => e.title === h.title && e.status !== 'rejected');
    if (hit) { h.state = 'dup'; h.why = 'Já está no Aprova'; }
  }

  return NextResponse.json({ title, highlights, files, notes });
}

/** Scanner por Google Docs. */
async function fromDoc(supabase: Supa, clientId: string, docId: string, kind: ScanKind) {
  let parsed: ReturnType<typeof parseDestaquesDoc>;
  try {
    parsed = parseDestaquesDoc(await fetchDocMarkdown(docId), kind);
    // o Markdown às vezes perde o link do "chip" da pasta: tenta pelo HTML
    if (!parsed.highlights.some((h) => h.folderId)) {
      const viaHtml = parseDestaquesDoc(docHtmlToMd(await fetchDocHtml(docId)), kind);
      if (viaHtml.highlights.some((h) => h.folderId)) parsed = viaHtml;
    }
  } catch (e) {
    const msg = e instanceof DriveError ? e.message : 'Não consegui falar com o Google agora. Tente de novo em instantes.';
    return NextResponse.json({ error: msg }, { status: 422 });
  }
  if (!parsed.highlights.length) {
    return NextResponse.json({ error: kind === 'stories'
      ? 'Não achei stories nesse doc. Cada sequência precisa de um título com a data ou um número (ex.: "04/12 – Bastidores" ou "1. Bastidores") e o link da pasta do Drive com os stories.'
      : 'Não achei destaques nesse doc. Cada destaque precisa de um título com número (ex.: "1. HORÁRIOS") e o link da pasta do Drive com os stories.' }, { status: 422 });
  }
  const list = parsed.highlights.slice(0, MAX_HIGHLIGHTS);
  const highlights: ScanHighlight[] = await Promise.all(list.map(async (d, i) => {
    const sn = kind === 'stories' ? storiesName(d.title) : null;
    const name = niceTitle(sn ? sn.name : d.title);
    const date = sn?.date ?? null;
    const base = { key: d.folderId ?? `doc-${i}`, folderId: d.folderId ?? '', name, title: scanTitle(kind, name, date), stories: [], cover: null, coverOptions: [], docText: d.text, ...(sn ? { date } : {}) };
    if (!d.folderId) return { ...base, state: 'raw' as const, why: 'Sem link da pasta no doc', flags: [`Coloque no doc o link da pasta do Drive com os stories ${kind === 'stories' ? 'desta sequência' : 'deste destaque'}.`] };
    const inner = await listFolderEntries(d.folderId).catch(() => null);
    if (!inner) return { ...base, state: 'raw' as const, why: 'Não consegui abrir a pasta', flags: ['A pasta precisa estar aberta para quem tem o link.'] };
    // a capa costuma ter o nome da pasta: usa esse nome para achar
    const h = buildHighlight({ id: d.folderId, name: d.folderName || inner.title || d.title }, inner.entries, kind);
    if (!sn) return { ...h, key: base.key, name, title: base.title, docText: d.text };
    // stories: a data vale a do doc; sem ela, a do nome da pasta
    const dt = date ?? h.date ?? null;
    const flags = dt ? h.flags.filter((f) => !f.startsWith('Não achei a data')) : h.flags;
    return { ...h, key: base.key, name, title: scanTitle(kind, name, dt), docText: d.text, date: dt, flags };
  }));
  const n = parsed.highlights.length;
  const notes = n > MAX_HIGHLIGHTS
    ? [kind === 'stories' ? `O doc tem ${n} sequências de stories: só as ${MAX_HIGHLIGHTS} primeiras entraram.` : `O doc tem ${n} destaques: só os ${MAX_HIGHLIGHTS} primeiros entraram.`]
    : [];
  return finish(supabase, clientId, parsed.title || (kind === 'stories' ? 'Stories' : 'Destaques'), highlights, notes, kind);
}
