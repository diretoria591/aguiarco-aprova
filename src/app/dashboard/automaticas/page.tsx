import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { addDays } from '@/lib/alteracoes';
import { todayYMD } from '@/lib/format';
import { carregarBase, garantirCiclos } from '@/lib/automaticas-server';
import { loadCarga } from '@/lib/carga-server';
import type { AutoCiclo } from '@/lib/automaticas';
import { AutomaticasView } from './automaticas-view';

export const metadata: Metadata = { title: 'Demandas do mês' };
export const dynamic = 'force-dynamic';

/** Demandas automáticas do mês (Kim e João): calendário de conteúdo e roteiros de cada cliente, com o cronograma. */
export default async function AutomaticasPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) redirect('/dashboard');
  const supabase = await createClient();
  const hoje = todayYMD();
  await garantirCiclos(supabase, hoje).catch(() => null);
  const [{ autos, pessoas }, ciclos, clientes, profs] = await Promise.all([
    carregarBase(supabase),
    supabase.from('auto_ciclos').select('*').gte('periodo_fim', addDays(hoje, -20)).order('sobe_em').order('so').limit(10),
    supabase.from('clients').select('id, name').eq('situacao', 'ativo').order('name'),
    supabase.from('profiles').select('id, writes_roteiros, does_design'),
  ]);
  const carga = await loadCarga(supabase, autos.flatMap((a) => [a.profile_id ?? '', a.designer_id ?? ''])).catch(() => ({ max: {}, dias: {} }));
  const flags = new Map(((profs.data ?? []) as { id: string; writes_roteiros: boolean | null; does_design: boolean | null }[]).map((p) => [p.id, p]));
  const pessoa = (p: (typeof pessoas)[number]) => ({ id: p.id, name: (p.nickname || '').trim() || p.name.split(' ')[0], days: p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5] });
  return (
    <AutomaticasView hoje={hoje} carga={carga.dias as Record<string, Record<string, number>>} autos={autos} ciclos={(ciclos.data ?? []) as AutoCiclo[]}
      clientes={(clientes.data ?? []) as { id: string; name: string }[]}
      escritoras={pessoas.filter((p) => flags.get(p.id)?.writes_roteiros || autos.some((a) => a.profile_id === p.id)).map(pessoa)}
      designers={pessoas.filter((p) => flags.get(p.id)?.does_design).map(pessoa)} />
  );
}
