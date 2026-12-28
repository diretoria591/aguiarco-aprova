'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { todayYMD } from '@/lib/format';
import { diaSemana } from '@/lib/rotinas';
import { diasComuns, assuntoLabel, DURACAO_MIN, type ReuniaoMarcada } from '@/lib/reunioes-equipe';

type Result = { ok: true; id?: string } | { ok: false; error: string };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f-]{36}$/i;
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });
const refresh = () => { revalidatePath('/dashboard/marcar-reuniao'); revalidatePath('/dashboard', 'layout'); };

/** Marca ou desmarca um dia livre para reunião (da própria pessoa). */
export async function setDiaLivre(dia: string, livre: boolean): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!YMD.test(dia) || diaSemana(dia) > 5) return { ok: false, error: 'Escolha um dia útil.' };
  if (dia <= todayYMD()) return { ok: false, error: 'Só dá para marcar dias a partir de amanhã.' };
  try {
    const supabase = await createClient();
    const me = v.real.id;
    if (livre) {
      const { error } = await supabase.from('reuniao_disponibilidade').upsert({ profile_id: me, dia }, { onConflict: 'profile_id,dia', ignoreDuplicates: true });
      if (error) throw error;
    } else {
      const { count } = await supabase.from('reunioes_marcadas').select('id', { count: 'exact', head: true }).eq('dia', dia).eq('status', 'marcada').contains('participantes', [me]);
      if (count) return { ok: false, error: 'Você já tem reunião marcada neste dia. Cancele a reunião antes.' };
      const { error } = await supabase.from('reuniao_disponibilidade').delete().eq('profile_id', me).eq('dia', dia);
      if (error) throw error;
    }
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Marca a reunião: confere que todos estão livres e sem outra reunião no dia; liga ao planejamento ou relatório. */
export async function marcarReuniao(input: { clientId: string; assunto: 'planejamento' | 'relatorio' | 'outro'; ref: string | null; participantes: string[]; dia: string; hora: string; combinado?: string }): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const me = v.real.id;
  if (!UUID.test(input.clientId)) return { ok: false, error: 'Escolha o cliente.' };
  if (!YMD.test(input.dia)) return { ok: false, error: 'Escolha o dia.' };
  if (!HORA.test(input.hora)) return { ok: false, error: 'Escolha o horário.' };
  const participantes = Array.from(new Set([me, ...input.participantes.filter((p) => UUID.test(p))]));
  try {
    const supabase = await createClient();
    const [{ data: livres }, { data: marcadas }, { data: cli }] = await Promise.all([
      supabase.from('reuniao_disponibilidade').select('profile_id, dia').eq('dia', input.dia).in('profile_id', participantes),
      supabase.from('reunioes_marcadas').select('*').eq('dia', input.dia).eq('status', 'marcada'),
      supabase.from('clients').select('name').eq('id', input.clientId).maybeSingle(),
    ]);
    const mapa: Record<string, string[]> = {};
    for (const l of (livres ?? []) as { profile_id: string; dia: string }[]) (mapa[l.profile_id] ??= []).push(l.dia);
    // fora dos dias livres: vale se quem marcou já combinou com todos e com o cliente (recado obrigatório)
    const combinado = String(input.combinado ?? '').trim().slice(0, 1000);
    if (!diasComuns([input.dia], participantes, mapa, (marcadas ?? []) as ReuniaoMarcada[]).length) {
      if (combinado.length < 10) return { ok: false, error: 'Neste dia alguém não marcou que está livre. Escreva com quem você já confirmou (equipe e cliente).' };
      const ocupado = ((marcadas ?? []) as ReuniaoMarcada[]).find((r) => r.hora === input.hora && r.participantes.some((p) => participantes.includes(p)));
      if (ocupado) return { ok: false, error: 'Nesse dia e horário alguém já tem outra reunião. Escolha outro horário.' };
    }
    const ref = input.ref && /^(plan|rel):[0-9a-f-]{36}$/i.test(input.ref) ? input.ref : null;
    const assunto = ref?.startsWith('plan:') ? 'planejamento' : ref?.startsWith('rel:') ? 'relatorio' : input.assunto;
    const { data, error } = await supabase.from('reunioes_marcadas').insert({
      client_id: input.clientId, dia: input.dia, hora: input.hora, duracao_min: DURACAO_MIN, participantes, assunto, ref,
      titulo: `${assuntoLabel(assunto)} · ${(cli as { name: string } | null)?.name ?? 'cliente'}`, criado_por: me, criado_por_nome: v.real.name,
      combinado: combinado || null,
    }).select('id').single();
    if (error) throw error;
    if (combinado) {
      await supabase.from('activity_logs').insert({
        client_id: input.clientId, type: 'reuniao_marcada', actor: v.real.name,
        action_text: `${v.real.name} marcou reunião (${input.dia} às ${input.hora}) fora dos dias livres: ${combinado.slice(0, 300)}`,
      });
    }
    // planejamento / relatório: registra a reunião (fecha o aviso do radar e a demanda de marcar)
    if (ref?.startsWith('plan:')) {
      const { error: e2 } = await supabase.from('planejamentos').update({ apresentacao: 'reuniao', meeting_date: input.dia, whatsapp_date: null, updated_at: new Date().toISOString() }).eq('id', ref.slice(5)).eq('status', 'entregue');
      if (e2) throw e2;
    } else if (ref?.startsWith('rel:')) {
      const { error: e2 } = await supabase.from('relatorios').update({ reuniao_marcada_em: new Date().toISOString(), reuniao_marcada_por: v.real.name }).eq('id', ref.slice(4)).is('reuniao_marcada_em', null);
      if (e2) throw e2;
    }
    refresh();
    revalidatePath('/dashboard/planejamento');
    return { ok: true, id: (data as { id: string }).id };
  } catch (e) { return fail(e); }
}

/** Cancela uma reunião marcada pelo Aprova (quem marcou, quem participa, a Kim ou o João). */
export async function cancelarReuniao(id: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const { data } = await supabase.from('reunioes_marcadas').select('criado_por, participantes').eq('id', id).maybeSingle();
    const r = data as { criado_por: string | null; participantes: string[] } | null;
    if (!r) return { ok: false, error: 'Reunião não encontrada.' };
    const revisor = v.real.owner || v.real.sections.includes('alteracoes');
    if (!revisor && r.criado_por !== v.real.id && !r.participantes.includes(v.real.id)) return { ok: false, error: 'Esta reunião é de outra pessoa.' };
    const { error } = await supabase.from('reunioes_marcadas').update({ status: 'cancelada' }).eq('id', id);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}
