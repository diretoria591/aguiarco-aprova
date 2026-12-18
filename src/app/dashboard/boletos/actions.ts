'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { syncBoletos } from '@/lib/boletos-server';

type R = { ok: true; novos?: number } | { ok: false; error: string };

/** Marca (ou desmarca) como pago. */
export async function marcarPago(id: string, pago: boolean): Promise<R> {
  const v = await currentViewer();
  if (!v?.real.owner) return { ok: false, error: 'Só a Kim.' };
  const supabase = await createClient();
  const { error } = await supabase.from('boletos').update({ pago_em: pago ? new Date().toISOString() : null }).eq('id', id).eq('profile_id', v.real.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** Procura agora no Gmail (fora isso, o Aprova procura sozinho a cada 10 minutos). */
export async function buscarBoletos(): Promise<R> {
  const v = await currentViewer();
  if (!v?.real.owner) return { ok: false, error: 'Só a Kim.' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'Falta a chave do Supabase no servidor.' };
  const r = (await syncBoletos(admin)).find((x) => x.profile === v.real.id);
  if (!r) return { ok: false, error: 'Seu Gmail não está conectado. Conecte em Reuniões › Conectar Gmail.' };
  if (r.error) return { ok: false, error: r.error };
  revalidatePath('/dashboard', 'layout');
  return { ok: true, novos: r.novos };
}
