import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer, requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { currentMonth, todayYMD } from '@/lib/format';
import { loadEstrategistas, loadPlanBoard } from '@/lib/planejamento-server';
import { PlanejamentoView } from './planejamento-view';

export const metadata: Metadata = { title: 'Planejamento' };
export const dynamic = 'force-dynamic';

/** Planejamento estratégico: a estrategista entrega e apresenta ao cliente; Kim e João abrem e acompanham. */
export default async function PlanejamentoPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  const supabase = await createClient();
  const [board, estrategistas, clientsRes] = await Promise.all([
    loadPlanBoard(supabase),
    loadEstrategistas(supabase),
    reviewer ? supabase.from('clients').select('id, name, strategist_id, client_type').order('name') : Promise.resolve({ data: [] }),
  ]);
  const mine = board.rows.filter((p) => p.profile_id === v.view.id);
  // sem a aba e sem planejamento com ela: vai para a primeira aba que tem
  if (!reviewer && !v.view.sections.includes('planejamento') && !mine.length) await requireSection('planejamento');
  const clients = ((clientsRes.data ?? []) as { id: string; name: string; strategist_id: string | null; client_type: string | null }[])
    .filter((c) => c.client_type !== 'pontual').map((c) => ({ id: c.id, name: c.name, strategist_id: c.strategist_id }));
  return (
    <PlanejamentoView rows={reviewer ? board.rows : mine} reviewer={reviewer} meId={v.view.id} estrategistas={estrategistas}
      clients={clients} today={todayYMD()} month={currentMonth()} error={board.error} />
  );
}
