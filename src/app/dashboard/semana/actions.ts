'use server';

import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { loadSemana } from '@/lib/semana-cliente-server';
import { textoSemana } from '@/lib/semana-cliente';

/** Gera o texto da semana de um cliente (Kim e João). */
export async function gerarSemana(clientId: string, ref: string): Promise<{ ok: true; texto: string; semana: [string, string] } | { ok: false; error: string }> {
  const v = await currentViewer();
  if (!v || !(v.real.owner || v.real.sections.includes('alteracoes'))) return { ok: false, error: 'Só a Kim e o João geram o relatório.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ref)) return { ok: false, error: 'Data inválida.' };
  try {
    const r = await loadSemana(await createClient(), String(clientId), ref);
    return { ok: true, texto: textoSemana(r.dados), semana: r.semana };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
