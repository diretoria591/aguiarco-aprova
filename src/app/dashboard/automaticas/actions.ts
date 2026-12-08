'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { criarCiclo } from '@/lib/automaticas-server';
import type { AutoCiclo, AutoTipo } from '@/lib/automaticas';
import { todayYMD } from '@/lib/format';

type Result = { ok: true; info?: string } | { ok: false; error: string };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

async function revisor() {
  const v = await currentViewer();
  return v && (v.real.owner || v.real.sections.includes('alteracoes')) ? v.real : null;
}
const refresh = () => { revalidatePath('/dashboard/automaticas'); revalidatePath('/dashboard', 'layout'); };

/** Liga/desliga e ajusta a demanda automática de um cliente. */
export async function salvarAuto(input: { clientId: string; tipo: AutoTipo; ativo: boolean; profileId: string | null; designerId: string | null; quantidade: number }): Promise<Result> {
  if (!(await revisor())) return { ok: false, error: 'Só a Kim e o João mexem nas demandas automáticas.' };
  if (input.ativo && !input.profileId) return { ok: false, error: 'Escolha quem faz.' };
  const q = Math.round(Number(input.quantidade) || 1);
  if (!(q >= 1 && q <= 60)) return { ok: false, error: 'Quantidade entre 1 e 60.' };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('auto_demandas').upsert({
      client_id: input.clientId, tipo: input.tipo, ativo: input.ativo, profile_id: input.profileId || null,
      designer_id: input.tipo === 'calendario' ? input.designerId || null : null, quantidade: q,
    }, { onConflict: 'client_id,tipo' });
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Muda as datas de um ciclo que ainda não subiu. */
export async function salvarCiclo(input: { id: string; sobeEm: string; textoIni: string; textoFim: string; arteFim: string; roteiroFim: string }): Promise<Result> {
  if (!(await revisor())) return { ok: false, error: 'Só a Kim e o João mexem nas demandas automáticas.' };
  if (![input.sobeEm, input.textoIni, input.textoFim, input.arteFim, input.roteiroFim].every((d) => YMD.test(d))) return { ok: false, error: 'Confira as datas.' };
  if (input.textoFim <= input.textoIni) return { ok: false, error: 'O prazo dos calendários precisa ser depois do dia em que começam.' };
  if (input.arteFim <= input.textoFim) return { ok: false, error: 'O prazo das artes precisa ser depois do prazo dos calendários.' };
  if (input.roteiroFim <= input.sobeEm) return { ok: false, error: 'O prazo dos roteiros precisa ser depois do dia em que sobe.' };
  if (input.textoIni < input.sobeEm) return { ok: false, error: 'Os calendários não começam antes do dia em que sobe.' };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('auto_ciclos').update({
      sobe_em: input.sobeEm, texto_ini: input.textoIni, texto_fim: input.textoFim, arte_fim: input.arteFim, roteiro_fim: input.roteiroFim,
    }).eq('id', input.id).is('criado_em', null).select('id');
    if (error) throw error;
    if (!data?.length) return { ok: false, error: 'Este ciclo já subiu: as datas não mudam mais.' };
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Sobe agora as demandas de um ciclo (sem esperar o dia). */
export async function subirAgora(id: string): Promise<Result> {
  if (!(await revisor())) return { ok: false, error: 'Só a Kim e o João mexem nas demandas automáticas.' };
  try {
    const supabase = await createClient();
    const { data } = await supabase.from('auto_ciclos').select('*').eq('id', id).maybeSingle();
    const c = data as AutoCiclo | null;
    if (!c) return { ok: false, error: 'Ciclo não encontrado.' };
    if (c.criado_em) return { ok: false, error: 'Este ciclo já subiu.' };
    const hoje = todayYMD();
    if (hoje >= c.texto_fim) return { ok: false, error: 'O prazo dos calendários deste ciclo já passou. Mude as datas antes de subir.' };
    const n = await criarCiclo(supabase, c, hoje);
    refresh();
    return { ok: true, info: `${n} demandas criadas.` };
  } catch (e) { return fail(e); }
}
