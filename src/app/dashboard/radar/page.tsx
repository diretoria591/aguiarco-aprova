import type { Metadata } from 'next';
import { requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { equipeToda } from '@/lib/equipe-server';
import { addDays } from '@/lib/alteracoes';
import { todayYMD } from '@/lib/format';
import { RadarView, type RadarRow } from './radar-view';
import { FeedbackMensalSection } from './feedback-mensal';
import { umMesDepois, type FeedbackMensal } from '@/lib/feedback-mensal';

export const metadata: Metadata = { title: 'Radar' };
export const dynamic = 'force-dynamic';

export default async function RadarPage() {
  await requireSection('radar');
  const supabase = await createClient();
  const [{ data }, equipe, fb] = await Promise.all([
    supabase.from('radar').select('*').order('status').order('mostrar_em').limit(200),
    equipeToda(supabase),
    supabase.from('feedback_mensal').select('*').order('revisar_em').limit(200),
  ]);
  const hoje = todayYMD();
  return (
    <div style={{ display: 'grid', gap: 18, maxWidth: 760 }}>
      <RadarView rows={(data ?? []) as RadarRow[]} equipe={equipe} amanha={addDays(hoje, 1)} hoje={hoje} />
      <FeedbackMensalSection rows={(fb.data ?? []) as FeedbackMensal[]} equipe={equipe} hoje={hoje} padrao={umMesDepois(hoje)} />
    </div>
  );
}
