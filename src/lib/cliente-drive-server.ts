import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normNome } from './cliente-cor';

/** Link da pasta do Drive de cada cliente (nome normalizado → link). Nunca derruba a tela. */
export async function loadDrives(supabase: SupabaseClient): Promise<Record<string, string>> {
  try {
    const { data, error } = await supabase.from('clients').select('name, drive_url');
    if (error) return {};
    return Object.fromEntries(((data ?? []) as { name: string; drive_url: string | null }[])
      .filter((c) => /^https:\/\//.test(c.drive_url ?? '')).map((c) => [normNome(c.name), c.drive_url as string]));
  } catch {
    return {};
  }
}
