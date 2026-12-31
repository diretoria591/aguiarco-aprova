import { PLANTAO_RECESSO } from './recesso';
import { createClient as createPlainClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseEnv } from './supabase/env';
import type { Post, PostVersion } from './types';

export type PortalClient = { name: string; contact_name: string; logo_url: string | null; revision_limit: number; collab_ig?: string | null; estrategia?: string | null; agenda?: string | null; avisoRecesso?: boolean; calendarios?: boolean; /** cor de destaque da área (ex.: Lipedema Pro em verde, para diferenciar do perfil pessoal da Suzane) */ cor?: string | null };
export type PortalData = { client: PortalClient; posts: Post[] };

/** Pedido da Kim: os calendários (do mês no fim da página e o calendário de conteúdo no "Em andamento") só para estes clientes (Suzane). */
export const CALENDARIOS_PORTAL = new Set(['9c1440ad-9b3b-45fc-b2f3-7a6eb92b4088']);

export const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

/** Cliente anônimo que envia o token no cabeçalho lido pelas policies de RLS. */
export function portalSupabase(token: string): SupabaseClient {
  const { url, anonKey } = supabaseEnv();
  return createPlainClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ac-portal' },
    global: { headers: { 'x-client-token': token } },
  });
}

/** Lê os dados do cliente — RLS garante que só voltam os dados deste token. */
export async function fetchPortal(supabase: SupabaseClient): Promise<PortalData | null> {
  const { data: client, error } = await supabase
    .from('clients').select('id,name,contact_name,logo_url,revision_limit,collab_ig,estrategia_portal,agenda_portal,portal_cor').maybeSingle();
  if (error) throw error;
  if (!client) return null;
  const { data: posts, error: e2 } = await supabase
    .from('posts')
    .select('*, post_media(*), comments(*)')
    .eq('client_id', client.id)
    // ordem de publicação: data agendada (mais cedo primeiro), depois ordem de envio
    .order('scheduled_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });
  if (e2) throw e2;
  // versões anteriores (a versão nova aparece primeiro e o cliente arrasta para ver as antigas)
  const ids = (posts ?? []).filter((p) => (p as Post).version > 1).map((p) => (p as Post).id);
  const { data: vers } = ids.length
    ? await supabase.from('post_versions').select('post_id, version, caption, media, created_at').in('post_id', ids)
    : { data: [] };
  const byPost = new Map<string, PostVersion[]>();
  for (const v of (vers ?? []) as PostVersion[]) byPost.set(v.post_id, [...(byPost.get(v.post_id) ?? []), v]);
  return {
    client: { name: client.name, contact_name: client.contact_name, logo_url: client.logo_url, revision_limit: client.revision_limit ?? 2, collab_ig: client.collab_ig ?? null, estrategia: client.estrategia_portal ?? null, agenda: client.agenda_portal ?? null, avisoRecesso: !PLANTAO_RECESSO.has(client.id), calendarios: CALENDARIOS_PORTAL.has(client.id), cor: (client as { portal_cor?: string | null }).portal_cor ?? null },
    posts: ((posts ?? []) as Post[]).map((p) => ({
      ...p,
      post_media: [...p.post_media].sort((a, b) => a.order_index - b.order_index),
      comments: [...p.comments].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      versions: (byPost.get(p.id) ?? []).filter((v) => v.version < p.version && v.media.length > 0).sort((a, b) => b.version - a.version),
    })),
  };
}

export function rpcError(e: unknown): string {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão. Tente novamente.';
  return m || 'Não foi possível concluir. Tente novamente.';
}
