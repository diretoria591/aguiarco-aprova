import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer, requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayYMD } from '@/lib/format';
import { loadClientsFull, loadDesignBoard, loadDesigners } from '@/lib/design-server';
import { DesignView, type DesignAba } from './design-view';

export const metadata: Metadata = { title: 'Design' };
export const dynamic = 'force-dynamic';

/** Fila das designers (por cliente) e o painel com todas as artes (Kim e João). */
export default async function DesignPage({ searchParams }: { searchParams: Promise<{ aba?: string; cliente?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  // quem não tem a seção Design (nem acompanha a equipe) vai para a primeira aba que tem
  if (!reviewer && !v.view.sections.includes('design')) await requireSection('design');
  const sp = await searchParams;
  const supabase = await createClient();
  const [board, designers] = await Promise.all([loadDesignBoard(supabase), loadDesigners(supabase)]);
  const mine = board.rows.filter((d) => d.profile_id === v.view.id && d.status !== 'cancelado');
  const clients = await loadClientsFull(supabase, board.rows.filter((d) => d.status === 'entregue' && !d.post_id).map((d) => d.client_id));
  const asked = (['fila', 'todas'] as DesignAba[]).find((a) => a === sp.aba);
  const aba: DesignAba = !reviewer ? 'fila' : asked ?? (mine.length || designers.some((d) => d.id === v.view.id) ? 'fila' : 'todas');
  return (
    <DesignView aba={aba} reviewer={reviewer} rows={board.rows} mine={mine} designers={designers} clients={clients}
      cliente={sp.cliente ?? null} today={todayYMD()} meId={v.view.id} error={board.error} />
  );
}
