import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { EUROPA, PALETA, normNome, type CoresClientes } from './cliente-cor';

/**
 * Cores dos clientes (nome → posição na paleta). Cliente sem cor recebe a menos usada e fica guardada.
 * Clientes da Europa (billing_region = 'europa') vêm como EUROPA: dourado.
 * Nunca derruba a tela: sem a coluna, volta vazio (a cor sai do nome).
 */
export async function loadCores(supabase: SupabaseClient): Promise<CoresClientes> {
  try {
    const { data, error } = await supabase.from('clients').select('id, name, cor, billing_region').order('created_at');
    if (error) return {};
    const rows = (data ?? []) as { id: string; name: string; cor: number | null; billing_region: string | null }[];
    const uso = new Array(PALETA.length).fill(0) as number[];
    for (const r of rows) if (r.cor != null) uso[r.cor % PALETA.length]++;
    for (const r of rows.filter((x) => x.cor == null)) {
      const livre = uso.indexOf(Math.min(...uso));
      r.cor = livre; uso[livre]++;
      await supabase.from('clients').update({ cor: livre }).eq('id', r.id);
    }
    return Object.fromEntries(rows.map((r) => [normNome(r.name), r.billing_region === 'europa' ? EUROPA : r.cor as number]));
  } catch {
    return {};
  }
}
