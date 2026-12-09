import type { Metadata } from 'next';
import { requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { equipeToda } from '@/lib/equipe-server';
import { addDays } from '@/lib/alteracoes';
import { todayYMD } from '@/lib/format';
import { RadarView, type RadarRow } from './radar-view';

export const metadata: Metadata = { title: 'Radar' };
export const dynamic = 'force-dynamic';

export default async function RadarPage() {
  await requireSection('radar');
  const supabase = await createClient();
  const [{ data }, equipe] = await Promise.all([
    supabase.from('radar').select('*').order('status').order('mostrar_em').limit(200),
    equipeToda(supabase),
  ]);
  return <RadarView rows={(data ?? []) as RadarRow[]} equipe={equipe} amanha={addDays(todayYMD(), 1)} hoje={todayYMD()} />;
}
