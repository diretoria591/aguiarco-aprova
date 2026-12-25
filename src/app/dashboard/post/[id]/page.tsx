import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fmtDate } from '@/lib/format';
import { Linkify } from '@/components/linkify';
import type { Comment, PostMedia } from '@/lib/types';
import { PostArquivos } from './post-arquivos';

export const metadata: Metadata = { title: 'Conteúdo' };
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPO: Partial<Record<Comment['kind'], string>> = { adjustment: 'Pediu ajuste', rejection: 'Reprovou', approval: 'Aprovou', comment: 'Comentou' };

/**
 * Um conteúdo só para olhar (arquivos, legenda e o que o cliente disse).
 * Abre para qualquer pessoa da equipe, mesmo sem a aba Clientes: é o link do
 * "Atenção para não ter retrabalho" das Demandas do mês.
 */
export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await currentViewer())) redirect('/login');
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from('posts')
    .select('id, title, caption, scheduled_date, client_id, clients(name), post_media(*), comments(*)')
    .eq('id', id).maybeSingle();
  if (!data) notFound();
  const post = data as unknown as {
    id: string; title: string; caption: string; scheduled_date: string | null; client_id: string;
    clients: { name: string } | { name: string }[] | null; post_media: PostMedia[]; comments: Comment[];
  };
  const cliente = (Array.isArray(post.clients) ? post.clients[0] : post.clients)?.name ?? 'Cliente';
  const media = [...(post.post_media ?? [])].sort((a, b) => a.order_index - b.order_index);
  const falas = (post.comments ?? [])
    .filter((c) => c.author_role === 'client' && c.content?.trim())
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  return (
    <div style={{ display: 'grid', gap: 14, maxWidth: 760 }}>
      <div>
        <p className="eyebrow" style={{ margin: 0 }}>{cliente}{post.scheduled_date ? ` · ${fmtDate(`${post.scheduled_date}T12:00:00`, false)}` : ''}</p>
        <h1 style={{ margin: '4px 0 0' }}>{post.title || 'Conteúdo'}</h1>
      </div>
      {media.length > 0 && <PostArquivos items={media} title={post.title || 'Conteúdo'} />}
      {post.caption?.trim() && (
        <div className="alt-ask" style={{ whiteSpace: 'pre-wrap' }}><b>Legenda:</b> <Linkify text={post.caption} /></div>
      )}
      <h2 style={{ margin: '8px 0 0', fontSize: 18 }}>O que o cliente disse</h2>
      {falas.length ? falas.map((c) => (
        <div key={c.id} className={c.kind === 'rejection' || c.kind === 'adjustment' ? 'alt-back' : 'alt-ask'} style={{ whiteSpace: 'pre-wrap' }}>
          <b>{TIPO[c.kind] ?? 'Comentou'} · {fmtDate(c.created_at)}:</b> <Linkify text={c.content} />
        </div>
      )) : <p className="muted">Nada por aqui.</p>}
      <p className="small muted" style={{ margin: 0 }}><Link prefetch={false} href="/dashboard/demandas">← Voltar para as demandas</Link></p>
    </div>
  );
}
