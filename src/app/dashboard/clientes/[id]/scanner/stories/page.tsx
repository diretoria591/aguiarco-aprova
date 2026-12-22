import { notFound } from 'next/navigation';
import { requireCliente } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { Client } from '@/lib/types';
import { DestaquesView } from '../destaques/destaques-view';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Scanner de stories: lê a pasta do Drive ou o doc (1 subpasta = 1 sequência de stories, com a data no nome). */
export default async function StoriesScannerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireCliente(id);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from('clients').select('id, name').eq('id', id).maybeSingle();
  if (!data) notFound();
  return <DestaquesView client={data as Pick<Client, 'id' | 'name'>} kind="stories" />;
}
