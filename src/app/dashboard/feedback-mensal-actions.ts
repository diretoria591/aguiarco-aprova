'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { todayYMD } from '@/lib/format';
import { teamMail } from '@/lib/team-mail';
import { umMesDepois } from '@/lib/feedback-mensal';

type R = { ok: true; warning?: string } | { ok: false; error: string };
const pode = (v: Awaited<ReturnType<typeof currentViewer>>) => !!v && (v.real.owner || v.real.sections.includes('desempenho'));

function revalidar() {
  revalidatePath('/dashboard/radar');
  revalidatePath('/dashboard', 'layout');
}

/** A Kim escreve o ponto de feedback: aparece no topo do Aprova da pessoa e vai por e-mail. */
export async function fbCriar(f: { profileId: string; titulo: string; detalhe: string; revisarEm: string }): Promise<R> {
  const v = await currentViewer();
  if (!pode(v)) return { ok: false, error: 'Só a Kim escreve feedback.' };
  const titulo = String(f.titulo ?? '').trim().slice(0, 300);
  if (!titulo) return { ok: false, error: 'Escreva o que precisa melhorar.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.revisarEm) || f.revisarEm <= todayYMD()) return { ok: false, error: 'Escolha uma data de revisão depois de hoje.' };
  const supabase = await createClient();
  const detalhe = String(f.detalhe ?? '').trim().slice(0, 4000);
  const { data, error } = await supabase.from('feedback_mensal').insert({
    profile_id: String(f.profileId), titulo, detalhe, revisar_em: f.revisarEm, created_by: v!.real.id, created_by_name: v!.real.name,
  }).select('id').single();
  if (error) return { ok: false, error: error.message };
  const warning = await teamMail(supabase, String(f.profileId), {
    tag: 'FEEDBACK', subject: `Feedback: ${titulo}`, lead: titulo, extra: detalhe || undefined,
    button: 'Abrir o Aprova', path: '/dashboard', key: `fb-${data.id}`,
    foot: 'Aparece no topo do seu Aprova até você marcar “Entendi, vou ajustar”. No mês que vem a gente vê juntas se melhorou.',
  }).catch(() => undefined);
  revalidar();
  return { ok: true, warning };
}

/** A pessoa leu: some do topo do Aprova dela. */
export async function fbCiente(id: string): Promise<R> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Entre de novo no Aprova.' };
  if (v.view.id !== v.real.id) return { ok: true };
  const { error } = await (await createClient()).rpc('feedback_mensal_ciente', { p_id: String(id) });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** A Kim confere no mês seguinte: melhorou (fecha) ou ainda não (volta para a pessoa e revisa daqui a um mês). */
export async function fbAvaliar(id: string, resultado: 'melhorou' | 'ainda_nao' | 'encerrado', nota: string): Promise<R> {
  const v = await currentViewer();
  if (!pode(v)) return { ok: false, error: 'Só a Kim avalia o feedback.' };
  const supabase = await createClient();
  const { data: f } = await supabase.from('feedback_mensal').select('id, profile_id, titulo, detalhe, rodada, historico').eq('id', String(id)).maybeSingle();
  if (!f) return { ok: false, error: 'Feedback não encontrado.' };
  const n = String(nota ?? '').trim().slice(0, 2000);
  const historico = [...((f.historico as unknown[]) ?? []), { em: new Date().toISOString(), resultado, nota: n }];
  const upd = resultado === 'ainda_nao'
    ? { historico, rodada: (f.rodada ?? 1) + 1, revisar_em: umMesDepois(todayYMD()), ciente_em: null }
    : { historico, status: resultado };
  const { error } = await supabase.from('feedback_mensal').update(upd).eq('id', f.id);
  if (error) return { ok: false, error: error.message };
  let warning: string | undefined;
  if (resultado === 'ainda_nao') {
    warning = await teamMail(supabase, f.profile_id, {
      tag: 'FEEDBACK', subject: `Feedback de novo: ${f.titulo}`, lead: `Este ponto ainda não melhorou no último mês: ${f.titulo}`,
      extra: [n, f.detalhe].filter(Boolean).join('\n\n') || undefined,
      button: 'Abrir o Aprova', path: '/dashboard', key: `fb-${f.id}-${historico.length}`,
      foot: 'A gente confere de novo no mês que vem. Se algo estiver atrapalhando, fala com a Kim.',
    }).catch(() => undefined);
  }
  revalidar();
  return { ok: true, warning };
}

export async function fbApagar(id: string): Promise<R> {
  const v = await currentViewer();
  if (!pode(v)) return { ok: false, error: 'Só a Kim apaga feedback.' };
  const { error } = await (await createClient()).from('feedback_mensal').delete().eq('id', String(id));
  if (error) return { ok: false, error: error.message };
  revalidar();
  return { ok: true };
}
