'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { clientsWithContent } from '@/lib/month-tasks';
import { firstName, monthName } from '@/lib/format';

/**
 * Depois que a social media salva os números de um cliente: avisa a estrategista dele por e-mail.
 * Enquanto faltam clientes, só o aviso na tela (no topo do Aprova da estrategista).
 * Quando todos os clientes dela ficam completos: e-mail "agora é sua vez" (uma vez por mês).
 * Depois disso, cada atualização de um cliente manda um e-mail curto.
 * Nunca falha o salvamento: volta só um aviso de texto.
 */
export async function avisarNumeros(clientId: string, month: string): Promise<{ warning?: string }> {
  const v = await currentViewer();
  if (!v || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return {};
  try {
    const supabase = await createClient();
    const { data: cli } = await supabase.from('clients').select('name, strategist_id').eq('id', clientId).maybeSingle();
    const c = cli as { name: string; strategist_id: string | null } | null;
    revalidatePath('/dashboard', 'layout');
    // sem estrategista ou a própria pessoa: ninguém para avisar
    if (!c?.strategist_id || c.strategist_id === v.real.id) return {};
    const sid = c.strategist_id;

    const [content, clientsRes, repRes, avisoRes] = await Promise.all([
      clientsWithContent(supabase, month),
      supabase.from('clients').select('id, name').eq('strategist_id', sid),
      supabase.from('relatorios').select('client_id, metrics_at').eq('ref_month', month),
      supabase.from('numeros_avisos').select('sent_at').eq('strategist_id', sid).eq('ref_month', month).maybeSingle(),
    ]);
    if (!content || clientsRes.error || repRes.error || avisoRes.error) return {};
    const done = new Set(((repRes.data ?? []) as { client_id: string; metrics_at: string | null }[]).filter((r) => r.metrics_at).map((r) => r.client_id));
    const mine = ((clientsRes.data ?? []) as { id: string; name: string }[]).filter((x) => content.has(x.id));
    const faltam = mine.filter((x) => !done.has(x.id));
    const quem = firstName(v.real.name);
    const mes = monthName(month);
    const path = `/dashboard/relatorios?mes=${month}`;

    if (avisoRes.data) {
      // já estava completo: é uma atualização
      return { warning: await teamMail(supabase, sid, {
        tag: 'NÚMEROS', key: `numeros-${clientId}-${month}`,
        subject: `${quem} atualizou os números de ${c.name} (${mes})`,
        lead: `${quem} atualizou os números de ${mes} de ${c.name}. Confira o relatório desse cliente.`,
        button: 'Abrir os relatórios', path,
        foot: 'Os números já estão no relatório e na apresentação.',
      }) };
    }
    if (faltam.length || !mine.length) return {};
    // completou agora: grava antes de enviar (duas abas salvando juntas não mandam dois e-mails)
    const { error: insErr } = await supabase.from('numeros_avisos').insert({ strategist_id: sid, ref_month: month });
    if (insErr) return {};
    return { warning: await teamMail(supabase, sid, {
      tag: 'NÚMEROS', key: `numeros-completo-${month}`,
      subject: `Números de ${mes} completos: agora é sua vez!`,
      lead: `${quem} já atualizou os números de ${mes} de todos os seus clientes (${mine.length}). Agora é sua vez de fazer os relatórios.`,
      extra: mine.map((x) => `• ${x.name}`).join('\n'),
      button: 'Fazer os relatórios', path,
      foot: 'Os números já estão no relatório e na apresentação de cada cliente.',
    }) };
  } catch (e) {
    return { warning: `Números salvos, mas o aviso não saiu: ${e instanceof Error ? e.message : String(e)}` };
  }
}
