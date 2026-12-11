import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { DriveError, fetchDocMarkdown, listFolder } from '@/lib/drive';
import { docIdFromUrl, driveRef, parseCalendar } from '@/lib/scanner';
import { lerPastaNumerada } from '@/lib/scanner-pasta';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Scanner: lê o calendário do Google Docs e devolve os posts para a revisão.
 * Body: { clientId, url, ate? }. Com `ate` (AAAA-MM-DD), só entram os posts até essa data
 * (clientes que recebem o envio por semana). Não grava nada.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente.' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId ?? '');
  const docId = docIdFromUrl(String(body.url ?? ''));
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.ate ?? '')) ? String(body.ate) : '';
  const pasta = driveRef(String(body.url ?? ''));

  // a política do banco só mostra o cliente para a equipe
  const { data: client } = await supabase.from('clients').select('id, aprovacao_interna').eq('id', clientId).maybeSingle();
  if (!client) return NextResponse.json({ error: 'Cliente não encontrado.' }, { status: 404 });

  // clientes com aprovação pela Aguiar&Co (ex.: JAH): pasta numerada do Drive, uma subpasta por post
  if (!docId && pasta?.folder && (client as { aprovacao_interna?: boolean }).aprovacao_interna) {
    const r = await lerPastaNumerada(pasta.id).catch(() => null);
    if (!r) return NextResponse.json({ error: 'O Aprova não conseguiu abrir a pasta. No Drive, clique em Compartilhar e deixe "Qualquer pessoa com o link" como Leitor.' }, { status: 422 });
    if (!r.posts.length) return NextResponse.json({ error: 'Não achei subpastas de post nessa pasta (ex.: 001, 002…).' }, { status: 422 });
    const titles = r.posts.map((p) => p.title);
    const { data: existing } = await supabase.from('posts').select('title, status').eq('client_id', clientId).in('title', titles);
    for (const p of r.posts) {
      const hit = (existing ?? []).find((e) => e.title === p.title && e.status !== 'rejected');
      if (hit) { p.state = 'dup'; p.why = 'Já está no Aprova'; }
    }
    return NextResponse.json({ docId: '', title: r.title, month: '', posts: r.posts, files: r.files, ate: '', later: 0, pasta: true });
  }
  if (!docId) return NextResponse.json({ error: 'Cole o link de um documento do Google Docs (docs.google.com/document/…).' }, { status: 400 });

  let md: string;
  try {
    md = await fetchDocMarkdown(docId);
  } catch (e) {
    const msg = e instanceof DriveError ? e.message : 'Não consegui falar com o Google agora. Tente de novo em instantes.';
    return NextResponse.json({ error: msg }, { status: 422 });
  }

  // "(APROVADO)" no calendário é o texto que o cliente aprovou: o post ainda vai para ele aprovar (não fica de fora)
  const result = parseCalendar(md, new Date(), true);

  // envio semanal: o que vem depois da data escolhida fica para o próximo scanner
  let later = 0;
  if (ate) {
    const keep = result.posts.filter((p) => p.date <= ate);
    later = result.posts.length - keep.length;
    result.posts = keep;
  }

  // pastas: abre e usa os arquivos de dentro (na ordem dos nomes) nos posts que vão entrar
  const withFolder = result.posts.filter((p) => p.state === 'ok' && p.media.some((m) => m.folder)).slice(0, 12);
  await Promise.all(withFolder.map(async (p) => {
    const expanded = [];
    for (const m of p.media) {
      if (!m.folder) { expanded.push(m); continue; }
      const files = await listFolder(m.id).catch(() => []);
      if (!files.length) {
        p.state = 'raw';
        p.why = `Não consegui abrir a pasta “${m.name}” (ela precisa estar aberta para quem tem o link)`;
        return;
      }
      expanded.push(...files);
    }
    p.media = expanded;
    expanded.forEach((f) => { if (!result.files.some((x) => x.id === f.id)) result.files.push(f); });
  }));

  // já existe no Aprova? (mesmo cliente, mesma data e mesmo formato)
  const dates = Array.from(new Set(result.posts.map((p) => p.date)));
  if (dates.length) {
    const { data: existing } = await supabase
      .from('posts').select('title, format, scheduled_date, status')
      .eq('client_id', clientId).in('scheduled_date', dates);
    for (const p of result.posts) {
      if (p.state === 'gone') continue;
      const hit = (existing ?? []).find((e) => e.scheduled_date === p.date && e.format === p.format && e.status !== 'rejected');
      if (hit) { p.state = 'dup'; p.why = `Já está no Aprova: “${hit.title}”`; }
    }
  }

  return NextResponse.json({ docId, ...result, ate, later });
}
