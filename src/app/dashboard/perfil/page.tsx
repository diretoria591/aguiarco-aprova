import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer, requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayYMD } from '@/lib/format';
import { loadDoers } from '@/lib/alteracoes-server';
import type { PerfilPedido } from '@/lib/perfil';
import { PerfilView } from './perfil-view';

export const metadata: Metadata = { title: 'Alterações no perfil' };
export const dynamic = 'force-dynamic';

/** Pedir alterações no perfil do cliente, acompanhar e conferir (Kim e João). */
export default async function PerfilPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  if (!reviewer && !v.view.sections.includes('perfil')) await requireSection('perfil');
  const supabase = await createClient();
  const since = new Date(Date.now() - 45 * 86400e3).toISOString();
  const [open, done, doers, clientsRes] = await Promise.all([
    supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)').in('status', ['fazendo', 'revisao']).order('due_date', { nullsFirst: false }),
    supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)').eq('status', 'concluido').gte('updated_at', since).order('done_at', { ascending: false }),
    loadDoers(supabase),
    supabase.from('clients').select('id, name').order('name'),
  ]);
  return (
    <PerfilView rows={[...(open.data ?? []), ...(done.data ?? [])] as PerfilPedido[]} doers={doers} reviewer={reviewer} meId={v.view.id}
      clients={(clientsRes.data ?? []) as { id: string; name: string }[]} today={todayYMD()} error={open.error?.message ?? null} />
  );
}
