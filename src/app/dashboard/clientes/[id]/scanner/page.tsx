import { notFound } from 'next/navigation';
import { requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { Client } from '@/lib/types';
import { ScannerView } from './scanner-view';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cadastrar posts pelo scanner: lê o calendário do Google Docs do cliente. */
export default async function ScannerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ doc?: string; origem?: string; arte?: string }> }) {
  await requireSection('clientes');
  const { id } = await params;
  // ?doc=: vem da arte conferida ("Arte ok e enviar para o cliente"), com o link do calendário já preenchido
  const sp = await searchParams;
  const doc = String(sp.doc ?? '');
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from('clients').select('id, name, segment, aviso_legal, aprovacao_interna').eq('id', id).maybeSingle();
  if (!data) notFound();
  return <ScannerView client={data as Pick<Client, 'id' | 'name' | 'segment' | 'aviso_legal' | 'aprovacao_interna'>} initialUrl={/^https:\/\/docs\.google\.com\/document\//.test(doc) ? doc.slice(0, 500) : ''} deArte={sp.origem === 'arte'} arteId={UUID.test(String(sp.arte ?? '')) ? String(sp.arte) : ''} />;
}
