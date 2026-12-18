import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { loadCores } from '@/lib/cliente-cor-server';
import { todayYMD } from '@/lib/format';
import { SemanaView } from './semana-view';

export const metadata: Metadata = { title: 'Relatório da semana' };
export const dynamic = 'force-dynamic';

/** Sexta: o panorama da semana para mandar a cada cliente no WhatsApp (Kim e João). */
export default async function SemanaPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  if (!(v.view.owner || v.view.sections.includes('alteracoes'))) redirect('/dashboard');
  const supabase = await createClient();
  const [{ data }, cores] = await Promise.all([
    supabase.from('clients').select('id, name').eq('situacao', 'ativo').eq('client_type', 'recorrente').order('name'),
    loadCores(supabase),
  ]);
  return <SemanaView clientes={(data ?? []) as { id: string; name: string }[]} hoje={todayYMD()} cores={cores} />;
}
