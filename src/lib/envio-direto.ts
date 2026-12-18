import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Nome do cliente se quem faz envia direto para ele aprovar (clients.envio_direto); senão, undefined. */
export async function envioDireto(supabase: SupabaseClient, clientId: string | null | undefined): Promise<string | undefined> {
  if (!clientId) return undefined;
  const { data } = await supabase.from('clients').select('name, envio_direto').eq('id', clientId).maybeSingle();
  const c = data as { name: string; envio_direto: boolean | null } | null;
  return c?.envio_direto ? c.name : undefined;
}
