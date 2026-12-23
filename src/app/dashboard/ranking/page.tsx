import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { addMonths, currentMonth, todayYMD } from '@/lib/format';
import { calcular, detalhar, type Detalhe } from '@/lib/ranking';
import { loadRanking, mesNome } from '@/lib/ranking-server';
import { RankingView, type Ganhadora } from './ranking-view';
import { PREMIOS } from '@/components/admin/premio-revelacao';

export const metadata: Metadata = { title: 'Ranking' };
export const dynamic = 'force-dynamic';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Ranking do mês: as participantes, a Kim e o João (quem revisa) veem tudo. */
export default async function RankingPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const supabase = await createClient();
  const sp = await searchParams;
  const atual = currentMonth();
  const mes = sp.mes && MONTH.test(sp.mes) && sp.mes <= atual ? sp.mes : atual;
  const premio = PREMIOS.find((p) => p.mes === mes) ?? null;
  const [{ pessoas, itens }, gan, vistosR] = await Promise.all([
    loadRanking(supabase, mes),
    supabase.from('ranking_ganhadoras').select('ref_month, profile_id, nome, pontos, premio').order('ref_month', { ascending: false }).limit(12),
    // quem já viu a revelação do prêmio (só a dona vê a lista)
    premio && v.real.owner
      ? supabase.from('premio_vistos').select('terminou, visto_em, profiles(name, nickname)').eq('mes', mes).order('visto_em')
      : Promise.resolve({ data: null }),
  ]);
  type V = { terminou: boolean; visto_em: string; profiles: { name: string; nickname: string | null } | { name: string; nickname: string | null }[] | null };
  const vistos = ((vistosR.data ?? []) as V[]).map((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return { nome: p?.nickname || p?.name || '?', terminou: r.terminou, em: r.visto_em };
  });
  // a Kim, quem revisa (João) e as participantes
  const pode = v.real.owner || v.view.sections.includes('alteracoes') || pessoas.some((p) => p.id === v.view.id);
  if (!pode) redirect('/dashboard/demandas');
  // mês fechado: só conta o que foi entregue até o último dia do mês (a conferência pode sair até o dia 5)
  const hoje = mes < atual ? `${addMonths(mes, 1)}-05` : todayYMD();
  const linhas = calcular(pessoas, itens, mes, hoje);
  const detalhes: Record<string, Detalhe[]> = Object.fromEntries(pessoas.map((p) => [p.id, detalhar(p, itens, mes, hoje)]));
  return (
    <RankingView linhas={linhas} detalhes={detalhes} mes={mes} mesNome={mesNome(mes)} atual={mes === atual} proxNome={mesNome(addMonths(mes, 1))}
      anterior={addMonths(mes, -1)} proximo={mes < atual ? addMonths(mes, 1) : null} meId={v.view.id} dona={!!v.real.owner}
      premio={premio} vistos={v.real.owner ? vistos : null}
      ganhadoras={((gan.data ?? []) as Ganhadora[]).map((g) => ({ ...g, mesNome: mesNome(g.ref_month) }))} />
  );
}
