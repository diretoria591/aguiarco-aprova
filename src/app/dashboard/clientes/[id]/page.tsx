import { requireCliente } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { ActivityLog, Client, Post } from '@/lib/types';
import { ClientView } from './client-view';
import { loadEntregasCliente } from '@/lib/entregas-cliente-server';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireCliente(id);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  const [clientRes, postsRes, eventsRes, othersRes, entregas] = await Promise.all([
    supabase.from('clients').select('*').eq('id', id).maybeSingle(),
    supabase
      .from('posts')
      .select('*, post_media(*), comments(*)')
      .eq('client_id', id)
      // ordem de publicação: data agendada (mais cedo primeiro), depois ordem de envio
      .order('scheduled_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    supabase
      .from('activity_logs')
      .select('*, posts(title)')
      .eq('client_id', id)
      .order('created_at', { ascending: false })
      .limit(60),
    supabase.from('clients').select('id, name').neq('id', id).order('name'),
    loadEntregasCliente(supabase, id),
  ]);
  if (!clientRes.data) notFound();

  const posts = ((postsRes.data ?? []) as Post[]).map((p) => ({
    ...p,
    post_media: [...p.post_media].sort((a, b) => a.order_index - b.order_index),
    comments: [...p.comments].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  }));

  return <ClientView client={clientRes.data as Client} posts={posts} entregas={entregas} events={(eventsRes.data ?? []) as ActivityLog[]} others={((othersRes.data ?? []) as { id: string; name: string }[]).filter((c) => !viewer.view.clientes || viewer.view.clientes.includes(c.id))} />;
}
