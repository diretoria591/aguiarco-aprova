import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, dayLabel } from './alteracoes';
import { nowHM, todayYMD } from './format';
import { loadCarga } from './carga-server';
import { writerName } from './pedidos-roteiro';
import { teamMail } from './team-mail';
import { diaSemana } from './rotinas';

/** Quando avisa: quarta-feira, a partir das 10h (dá tempo de adiantar na quarta, quinta e sexta). */
const DIA_AVISO = 3;
const HORA_AVISO = '10:00';
/** Semana cheia: em média 3 ou mais entregas por dia de trabalho, ou algum dia com 4 ou mais (ou acima do limite da pessoa). */
const MEDIA = 3;
const PICO = 4;

type Prof = { id: string; name: string; nickname: string | null; owner: boolean | null; delivery_days: number[] | null };

/** Os dias de trabalho da pessoa na semana que vem (segunda a sexta). */
function semanaQueVem(hoje: string, dias: number[]) {
  const seg = addDays(hoje, 8 - diaSemana(hoje));
  return [0, 1, 2, 3, 4].map((i) => addDays(seg, i)).filter((d) => dias.includes(diaSemana(d)));
}

/**
 * Chamado a cada 10 minutos. Na quarta, avisa quem tem a semana que vem cheia, para adiantar o que der.
 * Um aviso por pessoa por semana; a Kim recebe um resumo de quem foi avisado.
 */
export async function avisarSemanaCheia(supabase: SupabaseClient) {
  const hoje = todayYMD();
  if (diaSemana(hoje) !== DIA_AVISO || nowHM() < HORA_AVISO) return [];
  const { data } = await supabase.from('profiles').select('id, name, nickname, owner, delivery_days');
  const pessoas = ((data ?? []) as Prof[]).filter((p) => !p.owner);
  const semana = addDays(hoje, 8 - diaSemana(hoje));
  const { data: ja } = await supabase.from('avisos_semana').select('profile_id').eq('semana', semana);
  const avisadas = new Set((ja ?? []).map((x) => x.profile_id as string));
  const faltam = pessoas.filter((p) => !avisadas.has(p.id));
  if (!faltam.length) return [];
  const carga = await loadCarga(supabase, faltam.map((p) => p.id));
  const out: { nome: string; total: number; dias: string }[] = [];
  for (const p of faltam) {
    const dias = semanaQueVem(hoje, p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]);
    if (!dias.length) continue;
    const n = dias.map((d) => carga.dias[p.id]?.[d] ?? 0);
    const total = n.reduce((a, b) => a + b, 0);
    const max = carga.max[p.id];
    const pico = Math.max(...n);
    const cheia = total / dias.length >= MEDIA || pico >= PICO || (!!max && pico > max);
    // marca a semana como vista, cheia ou não (não confere de novo)
    await supabase.from('avisos_semana').upsert({ profile_id: p.id, semana, cheia, total }, { onConflict: 'profile_id,semana', ignoreDuplicates: true });
    if (!cheia) continue;
    const porDia = dias.map((d, i) => `• ${dayLabel(d, true)}: ${n[i]} entrega${n[i] === 1 ? '' : 's'}`).join('\n');
    const periodo = `${dias[0].slice(8, 10)}/${dias[0].slice(5, 7)} a ${dias[dias.length - 1].slice(8, 10)}/${dias[dias.length - 1].slice(5, 7)}`;
    await teamMail(supabase, p.id, {
      tag: 'SEMANA CHEIA', subject: 'A semana que vem vai ser mais cheia: dá para adiantar?',
      lead: `Passando para te avisar com antecedência: a semana que vem (${periodo}) vai ser mais cheia, com ${total} entregas. Se conseguir adiantar alguma coisa a partir de agora, adianta: assim a sua semana fica mais tranquila. 💪`,
      extra: porDia, button: 'Abrir o meu quadro', path: '/dashboard/demandas',
      foot: 'No Meu quadro, as demandas de "Mais para frente" e "Até a próxima semana" já podem ser adiantadas. Qualquer coisa, fale com a Kim ou o João.', key: `semana-cheia-${p.id}-${semana}`,
    }).catch(() => null);
    out.push({ nome: writerName(p), total, dias: n.join('/') });
  }
  // resumo para a Kim
  const dono = (data as Prof[] | null)?.find((p) => p.owner);
  if (out.length && dono) {
    await teamMail(supabase, dono.id, {
      tag: 'SEMANA CHEIA', subject: `Semana que vem cheia: ${out.map((o) => o.nome).join(', ')}`,
      lead: `O Aprova avisou ${out.length === 1 ? 'esta pessoa' : 'estas pessoas'} que a semana que vem vai ser mais cheia e pediu para adiantarem o que der.`,
      extra: out.map((o) => `• ${o.nome}: ${o.total} entregas (por dia: ${o.dias})`).join('\n'), button: 'Ver o quadro da equipe', path: '/dashboard/demandas',
      foot: 'Se precisar, mude prazos ou passe demandas para outra pessoa.', key: `semana-cheia-resumo-${semana}`,
    }).catch(() => null);
  }
  return out.map((o) => `${o.nome}: ${o.total}`);
}
