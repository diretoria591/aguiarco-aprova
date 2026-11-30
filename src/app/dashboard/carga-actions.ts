'use server';

import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { loadCarga } from '@/lib/carga-server';
import type { Carga } from '@/lib/carga';

/** Quantas entregas cada pessoa já tem por dia e o limite dela (para os avisos ao passar uma demanda). */
export async function cargaEquipe(ids: string[]): Promise<Carga> {
  if (!(await currentViewer())) return { max: {}, dias: {} };
  try {
    return await loadCarga(await createClient(), (ids ?? []).slice(0, 50).map(String));
  } catch {
    return { max: {}, dias: {} };
  }
}
