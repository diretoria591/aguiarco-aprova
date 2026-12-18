import { dayLabel } from '@/lib/alteracoes';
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
    const { data: existing } = await supabase.from('posts').select('id, title, status').eq('client_id', clientId).in('title', titles);
    const motivos = await motivosReprovados(supabase, (existing ?? []).filter((e) => e.status === 'rejected').map((e) => e.id));
    const onde = await ondeEsta(supabase, (existing ?? []).filter((e) => e.status !== 'rejected'));
    for (const p of r.posts) {
      const hit = (existing ?? []).find((e) => e.title === p.title && e.status !== 'rejected');
      if (hit) { p.state = 'dup'; p.why = `Já está no Aprova · ${onde.get(hit.id)}`; continue; }
      const rej = (existing ?? []).find((e) => e.title === p.title && e.status === 'rejected');
      if (rej) p.reprovado = { titulo: rej.title, motivo: motivos.get(rej.id) ?? '' };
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
      .from('posts').select('id, title, format, scheduled_date, status')
      .eq('client_id', clientId).in('scheduled_date', dates);
    const motivos = await motivosReprovados(supabase, (existing ?? []).filter((e) => e.status === 'rejected').map((e) => e.id));
    const onde = await ondeEsta(supabase, (existing ?? []).filter((e) => e.status !== 'rejected'));
    for (const p of result.posts) {
      const mesmo = (e: { scheduled_date: string | null; format: string }) => e.scheduled_date === p.date && e.format === p.format;
      const hit = (existing ?? []).find((e) => mesmo(e) && e.status !== 'rejected');
      // reprovado pelo cliente (e nada novo no lugar): não some, aparece com o motivo
      const rej = hit ? null : (existing ?? []).filter((e) => mesmo(e) && e.status === 'rejected').pop();
      if (rej) p.reprovado = { titulo: rej.title, motivo: motivos.get(rej.id) ?? '' };
      if (p.state === 'gone') continue;
      if (hit) { p.state = 'dup'; p.why = `Já está no Aprova · ${onde.get(hit.id)}: “${hit.title}”`; }
    }
  }

  return NextResponse.json({ docId, ...result, ate, later });
}

/**
 * Onde está o post que já existe, para achar fácil: com a equipe (alteração com quem, e o prazo),
 * esperando o cliente aprovar, o cliente pediu ajuste, aprovado.
 */
async function ondeEsta(supabase: Awaited<ReturnType<typeof createClient>>, posts: { id: string; status: string }[]) {
  const m = new Map<string, string>();
  if (!posts.length) return m;
  const { data } = await supabase.from('alteracoes').select('post_id, alteracao_etapas(name, status, due_date, ordem)')
    .in('post_id', posts.map((p) => p.id)).eq('status', 'fazendo');
  const comQuem = new Map<string, string>();
  for (const a of (data ?? []) as { post_id: string; alteracao_etapas: { name: string; status: string; due_date: string | null; ordem: number }[] | null }[]) {
    const etapas = [...(a.alteracao_etapas ?? [])].sort((x, y) => x.ordem - y.ordem);
    const vez = etapas.find((e) => e.status === 'fazendo') ?? etapas.find((e) => e.status === 'aguardando');
    if (vez) comQuem.set(a.post_id, `com ${vez.name} (alteração${vez.due_date ? `, prazo ${dayLabel(vez.due_date)}` : ''})`);
  }
  for (const p of posts) {
    const q = comQuem.get(p.id);
    m.set(p.id, p.status === 'interno' ? `com a equipe${q ? `: ${q}` : ''} · veja em Alterações`
      : p.status === 'pending' ? 'esperando o cliente aprovar'
      : p.status === 'adjustment_requested' ? `o cliente pediu ajuste${q ? `: ${q}` : ''}`
      : p.status === 'approved' ? 'aprovado pelo cliente' : 'no Aprova');
  }
  return m;
}

/** Motivo que o cliente deu ao reprovar (ou ao pedir a alteração que acabou declinada): o último comentário dele. */
async function motivosReprovados(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  const m = new Map<string, string>();
  if (!ids.length) return m;
  const { data } = await supabase.from('comments').select('post_id, content, created_at')
    .in('post_id', ids).eq('author_role', 'client').in('kind', ['rejection', 'adjustment']).order('created_at');
  for (const c of (data ?? []) as { post_id: string; content: string }[]) m.set(c.post_id, String(c.content ?? '').replace(/^Reprovado:\s*/i, '').trim());
  return m;
}
