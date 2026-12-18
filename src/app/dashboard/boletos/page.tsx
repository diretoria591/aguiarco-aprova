import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayYMD } from '@/lib/format';
import type { Boleto } from '@/lib/boletos';
import { BoletosView } from './boletos-view';

export const metadata: Metadata = { title: 'Boletos' };
export const dynamic = 'force-dynamic';

/** Boletos e guias para pagar (Simples Nacional, INSS…), que a contadora manda no e-mail. Só a Kim. */
export default async function BoletosPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  if (!v.real.owner || v.view.id !== v.real.id) redirect('/dashboard');
  const supabase = await createClient();
  const { data } = await supabase.from('boletos').select('*').eq('profile_id', v.real.id).order('vencimento', { ascending: true, nullsFirst: false }).limit(200);
  return <BoletosView boletos={(data ?? []) as Boleto[]} hoje={todayYMD()} />;
}
