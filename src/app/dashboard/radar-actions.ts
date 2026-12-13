'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { todayYMD } from '@/lib/format';
import { diasUteis } from '@/lib/rotinas';
import { addDays } from '@/lib/alteracoes';

/** O dia `dia` do mês seguinte ao de `hoje` (em mês mais curto, o último dia). */
function proximoDiaDoMes(hoje: string, dia: number) {
  const [y, m] = hoje.split('-').map(Number);
  const ano = m === 12 ? y + 1 : y;
  const mes = m === 12 ? 1 : m + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

/** "Tô ciente, estou vendo": some e volta depois de alguns dias úteis. "Resolvido": fecha de vez (o que se repete volta depois de N dias). */
export async function radarMarcar(id: string, resolvido: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await currentViewer())) return { ok: false, error: 'Entre de novo no Aprova.' };
  const supabase = await createClient();
  const { data: r } = await supabase.from('radar').select('id, voltar_uteis, ciente_n, repetir_dias, repetir_dia, repetir_mes_dia').eq('id', String(id)).maybeSingle();
  if (!r) return { ok: false, error: 'Aviso não encontrado.' };
  const now = new Date().toISOString();
  const { repetir_dias: repetir, repetir_dia: diaFixo, repetir_mes_dia: diaMes } = r as { repetir_dias?: number | null; repetir_dia?: number | null; repetir_mes_dia?: number | null };
  // dia da semana fixo (ex.: toda terça): o próximo desse dia, depois de hoje. Dia do mês (ex.: todo dia 5): esse dia no mês seguinte
  const proxima = (() => {
    if (diaMes) return proximoDiaDoMes(todayYMD(), diaMes);
    if (!repetir) return null;
    if (diaFixo == null) return addDays(todayYMD(), repetir);
    const hoje = todayYMD();
    const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
    const ate = ((diaFixo - dow + 7) % 7) || 7;
    return addDays(hoje, ate + Math.max(0, repetir - 7));
  })();
  const { error } = await supabase.from('radar').update(resolvido
    ? proxima ? { mostrar_em: proxima, resolvido_em: now, ciente_n: 0 } : { status: 'resolvido', resolvido_em: now }
    : { mostrar_em: diasUteis(todayYMD(), r.voltar_uteis || 4), ciente_em: now, ciente_n: (r.ciente_n ?? 0) + 1 }).eq('id', r.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** A Kim cria um aviso no radar de alguém (sem pedir para o Claude). */
export async function radarCriar(f: { profileId: string; titulo: string; detalhe: string; mostrarEm: string; voltarUteis: number; feitoLabel: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const v = await currentViewer();
  if (!v?.real.owner) return { ok: false, error: 'Só a Kim cria avisos no radar.' };
  const titulo = String(f.titulo ?? '').trim().slice(0, 300);
  if (!titulo) return { ok: false, error: 'Escreva o aviso.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.mostrarEm)) return { ok: false, error: 'Escolha a data.' };
  const supabase = await createClient();
  const { error } = await supabase.from('radar').insert({
    profile_id: String(f.profileId), titulo, detalhe: String(f.detalhe ?? '').trim().slice(0, 3000), mostrar_em: f.mostrarEm,
    voltar_uteis: Math.min(30, Math.max(1, Math.round(Number(f.voltarUteis)) || 4)),
    feito_label: String(f.feitoLabel ?? '').trim().slice(0, 60) || 'Resolvido', created_by_name: v.real.name,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

export async function radarApagar(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const v = await currentViewer();
  if (!v?.real.owner) return { ok: false, error: 'Só a Kim apaga avisos do radar.' };
  const { error } = await (await createClient()).from('radar').delete().eq('id', String(id));
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}
