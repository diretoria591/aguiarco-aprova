'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { monthName } from '@/lib/format';

type Result = { ok: true } | { ok: false; error: string };

/** Cobra a estrategista de marcar a reunião do relatório (e-mail para ela) e tira da lista por um dia. */
export async function cobrarReuniao(input: { profileId: string; mes: string; clientIds: string[]; email: boolean }): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Entre de novo no Aprova.' };
  const supabase = await createClient();
  const ids = (input.clientIds ?? []).slice(0, 50).map(String);
  if (!ids.length) return { ok: false, error: 'Nada para cobrar.' };
  if (input.email) {
    const { data: cls } = await supabase.from('clients').select('name').in('id', ids).order('name');
    const nomes = ((cls ?? []) as { name: string }[]).map((c) => c.name);
    const falhou = await teamMail(supabase, input.profileId, {
      tag: 'REUNIÃO DO RELATÓRIO', subject: nomes.length === 1 ? `Marcar a reunião do relatório · ${nomes[0]}` : 'Marcar as reuniões dos relatórios',
      lead: `O relatório de ${monthName(input.mes).toLowerCase()} já está pronto, mas a reunião com o cliente ainda não foi marcada: ${nomes.join(', ')}. Marque hoje, por favor.`,
      button: 'Abrir os relatórios', path: `/dashboard/relatorios?mes=${input.mes}`,
      foot: 'Depois de marcar, abra o relatório e clique em "Já marquei a reunião".', key: `reuniao-${input.profileId}-${input.mes}-${Date.now()}`,
    }).catch((e) => String(e));
    if (falhou) return { ok: false, error: falhou };
  }
  const { error } = await supabase.from('relatorios').update({ reuniao_cobrada_em: new Date().toISOString() }).eq('ref_month', input.mes).in('client_id', ids);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard/cobrar');
  return { ok: true };
}

/** A reunião já foi marcada (sai da lista). */
export async function reuniaoMarcada(input: { clientId: string; mes: string }): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Entre de novo no Aprova.' };
  const { error } = await (await createClient()).from('relatorios')
    .update({ reuniao_marcada_em: new Date().toISOString(), reuniao_marcada_por: v.real.name })
    .eq('client_id', input.clientId).eq('ref_month', input.mes);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard/cobrar');
  return { ok: true };
}
