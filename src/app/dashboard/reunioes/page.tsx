import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { googleConfigured } from '@/lib/gmail';
import type { Rascunho } from '@/lib/reunioes';
import { ReunioesView, type Conexao } from './reunioes-view';

export const metadata: Metadata = { title: 'Reuniões' };
export const dynamic = 'force-dynamic';

/**
 * Reuniões → demandas. Todo mundo da equipe conecta o próprio Gmail aqui; Kim e João (e quem teve a
 * reunião lida no próprio Gmail) revisam os rascunhos das anotações do Gemini e aprovam o que vira tarefa.
 */
export default async function ReunioesPage({ searchParams }: { searchParams: Promise<{ gmail?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const sp = await searchParams;
  const supabase = await createClient();
  const revisor = v.real.owner || v.real.sections.includes('alteracoes');
  const [status, rasc, equipe, clientes] = await Promise.all([
    supabase.rpc('reuniao_gmail_status'),
    // Kim e João: todas as reuniões; os outros: só as reuniões que o Gmail da pessoa leu
    (revisor
      ? supabase.from('reuniao_rascunhos').select('*, reuniao_notas(titulo, recebido_em)')
      : supabase.from('reuniao_rascunhos').select('*, reuniao_notas!inner(titulo, recebido_em, lido_por)').eq('reuniao_notas.lido_por', v.real.id))
      .or(`status.eq.pendente,revisado_em.gte.${new Date(Date.now() - 14 * 86400e3).toISOString()}`)
      .order('created_at', { ascending: false }).order('ordem').limit(200),
    supabase.from('profiles').select('id, name, nickname').order('name'),
    supabase.from('clients').select('id, name').order('name'),
  ]);
  const conexoes = ((status.data ?? []) as Conexao[]);
  return (
    <ReunioesView meId={v.real.id} revisor={revisor || !!rasc.data?.length} aviso={sp.gmail ?? null} configurado={googleConfigured()}
      minha={conexoes.find((c) => c.profile_id === v.real.id) ?? null} conexoes={conexoes}
      rascunhos={(rasc.data ?? []) as Rascunho[]} equipe={(equipe.data ?? []) as { id: string; name: string; nickname: string | null }[]}
      clientes={(clientes.data ?? []) as { id: string; name: string }[]} />
  );
}
