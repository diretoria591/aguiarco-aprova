import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Feedback de cliente que a pessoa ainda não leu (aparece no topo do Aprova). */
export type FeedbackCliente = { id: string; client_id: string; cliente: string; author: string; body: string; at: string };

export async function loadFeedbacks(supabase: SupabaseClient, profileId: string): Promise<FeedbackCliente[]> {
  const since = new Date(Date.now() - 60 * 86400e3).toISOString();
  const { data, error } = await supabase.from('cliente_feedbacks')
    .select('id, client_id, author_name, body, created_at, clients(name)')
    .contains('para', [profileId]).not('lido_por', 'cs', `{${profileId}}`)
    .gte('created_at', since).order('created_at', { ascending: false }).limit(10);
  if (error) return [];
  type Row = { id: string; client_id: string; author_name: string; body: string; created_at: string; clients: { name: string } | { name: string }[] | null };
  return ((data ?? []) as Row[]).map((r) => {
    const c = Array.isArray(r.clients) ? r.clients[0] : r.clients;
    return { id: r.id, client_id: r.client_id, cliente: c?.name ?? 'Cliente', author: r.author_name, body: r.body, at: r.created_at };
  });
}
