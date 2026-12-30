'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { enviarWhatsapp } from '@/lib/whatsapp';
import { firstName } from '@/lib/format';

type R = { ok: true; msg: string } | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function adminOk() {
  const v = await currentViewer();
  return !!v && (v.real.owner || v.real.role === 'admin');
}

/** Contrato para assinar (Autentique): guarda o link e manda o WhatsApp para o cliente. */
export async function enviarContrato(clientId: string, url: string): Promise<R> {
  if (!(await adminOk())) return { ok: false, error: 'Só a Kim e o João enviam contrato.' };
  const link = String(url ?? '').trim();
  if (!UUID.test(clientId)) return { ok: false, error: 'Cliente inválido.' };
  if (!/^https:\/\/\S+$/.test(link)) return { ok: false, error: 'Cole o link de assinatura da Autentique (começa com https://).' };
  const db = createAdminClient();
  if (!db) return { ok: false, error: 'Banco indisponível.' };
  const agora = new Date().toISOString();
  const { data: c, error } = await db.from('clients')
    .update({ contract_sign_url: link, contract_sent_at: agora, contract_signed_at: null })
    .eq('id', clientId).select('id, name, contact_name, whatsapp').maybeSingle();
  if (error || !c) return { ok: false, error: error?.message ?? 'Cliente não encontrado.' };
  await db.from('activity_logs').insert({ client_id: c.id, type: 'contrato', actor: 'Aprova', action_text: 'Contrato enviado para assinatura (Autentique)' });
  revalidatePath(`/dashboard/clientes/${c.id}`);
  if (!c.whatsapp) return { ok: true, msg: 'Contrato salvo. Cliente sem WhatsApp cadastrado: mande o link por e-mail ou pelo grupo.' };
  const r = await enviarWhatsapp(db, {
    chave: `contrato:${c.id}:${agora}`, tipo: 'contrato_assinar', modelo: 'contrato_assinar_v2', para: c.whatsapp, clientId: c.id,
    params: [firstName(c.contact_name) || c.name, c.name, link],
  });
  return /enviado/.test(r) ? { ok: true, msg: 'Contrato enviado no WhatsApp do cliente' } : { ok: true, msg: `Contrato salvo, mas o WhatsApp não saiu (${r.split(': ').slice(1).join(': ')}). Mande o link pelo grupo.` };
}

/** Marca o contrato como assinado: para os lembretes. */
export async function marcarContratoAssinado(clientId: string): Promise<R> {
  if (!(await adminOk())) return { ok: false, error: 'Só a Kim e o João marcam o contrato.' };
  const db = createAdminClient();
  if (!db || !UUID.test(clientId)) return { ok: false, error: 'Cliente inválido.' };
  const { error } = await db.from('clients').update({ contract_signed_at: new Date().toISOString() }).eq('id', clientId);
  if (error) return { ok: false, error: error.message };
  await db.from('activity_logs').insert({ client_id: clientId, type: 'contrato', actor: 'Aprova', action_text: 'Contrato assinado' });
  revalidatePath(`/dashboard/clientes/${clientId}`);
  return { ok: true, msg: 'Contrato marcado como assinado' };
}
