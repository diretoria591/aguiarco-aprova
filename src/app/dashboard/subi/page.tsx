import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayYMD } from '@/lib/format';
import { loadSubi } from '@/lib/demandas-server';
import { SubiView } from './subi-view';

export const metadata: Metadata = { title: 'Demandas que eu subi' };
export const dynamic = 'force-dynamic';

/** Tudo o que a pessoa pediu para alguém da equipe: prazo, entrega, o que fechou e o que falta. */
export default async function SubiPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const supabase = await createClient();
  const today = todayYMD();
  const { rows, error } = await loadSubi(supabase, v.view.id, today);
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  return <SubiView rows={rows} error={error} today={today} reviewer={reviewer} />;
}
