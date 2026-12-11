import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { requireSection } from '@/lib/auth';
import type { Client, Post, Profile } from '@/lib/types';
import { AgendaView, type AgendaPost } from './agenda-view';
import { quemAgenda, toAgendadores } from '@/lib/agenda-divisao';

export const metadata: Metadata = { title: 'Agendamento' };
export const dynamic = 'force-dynamic';

/** Concluídos aparecem por 30 dias depois do aviso ao cliente. */
const DONE_DAYS = 30;

export default async function AgendamentoPage() {
  const { view } = await requireSection('agendamento');
  const supabase = await createClient();
  const since = new Date(Date.now() - DONE_DAYS * 86400e3).toISOString();

  const [postsRes, profilesRes] = await Promise.all([
    supabase
      .from('posts')
      .select('*, post_media(*), clients(id,name,logo_url,instagram,segment,collab_ig,aviso_agendar)')
      .eq('status', 'approved')
      .eq('is_roteiro', false)
      .or(`client_notified_at.is.null,client_notified_at.gt.${since}`)
      .order('scheduled_date', { ascending: true, nullsFirst: false }),
    supabase.from('profiles').select('*'),
  ]);

  // quem agenda vê só o que é dela (Equipe → Agenda); a dona e quem revisa veem tudo
  const ags = toAgendadores((profilesRes.data ?? []) as Parameters<typeof toAgendadores>[0]);
  const soMinhas = !view.owner && !view.sections.includes('alteracoes') && ags.some((a) => a.id === view.id);
  const names = new Map(((profilesRes.data ?? []) as Profile[]).map((p) => [p.id, p.name || p.email]));
  type Row = Post & { clients: Pick<Client, 'id' | 'name' | 'logo_url' | 'instagram' | 'segment' | 'collab_ig' | 'aviso_agendar'> | null };
  const posts: AgendaPost[] = ((postsRes.data ?? []) as Row[])
    .filter((p) => p.clients)
    .filter((p) => !soMinhas || quemAgenda(p, ags).includes(view.id))
    .map((p) => ({
      ...p,
      comments: [],
      client: p.clients!,
      scheduled_by_name: p.scheduled_by ? names.get(p.scheduled_by) ?? 'Equipe' : null,
      client_notified_by_name: p.client_notified_by ? names.get(p.client_notified_by) ?? 'Equipe' : null,
    }));

  return <AgendaView posts={posts} error={postsRes.error?.message ?? null} />;
}
