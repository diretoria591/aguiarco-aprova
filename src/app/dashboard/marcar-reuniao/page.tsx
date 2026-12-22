import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { addDays } from '@/lib/alteracoes';
import { monthLabel, todayYMD } from '@/lib/format';
import { writerName } from '@/lib/pedidos-roteiro';
import { planTitle } from '@/lib/planejamento';
import type { Pendente, Pessoa, ReuniaoMarcada } from '@/lib/reunioes-equipe';
import { MarcarReuniaoView } from './marcar-reuniao-view';

export const metadata: Metadata = { title: 'Marcar reunião' };
export const dynamic = 'force-dynamic';

const FORA = /^let[ií]cia\b/i;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

/** Id da agenda compartilhada "Clientes · Aguiar&Co", tirado do endereço iCal (para o convite já abrir nela). */
function agendaId() {
  const m = /\/ical\/([^/]+)\//.exec(process.env.AGENDA_ICS_URL ?? '');
  try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; }
}

export default async function MarcarReuniaoPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const supabase = await createClient();
  const hoje = todayYMD();
  const ate = addDays(hoje, 62);
  const [pf, disp, marc, cs, pla, rel] = await Promise.all([
    supabase.from('profiles').select('id, name, nickname, email').order('name'),
    supabase.from('reuniao_disponibilidade').select('profile_id, dia').gt('dia', hoje).lte('dia', ate),
    supabase.from('reunioes_marcadas').select('*, clients(name)').gte('dia', hoje).eq('status', 'marcada').order('dia').order('hora'),
    supabase.from('clients').select('id, name, whatsapp').eq('situacao', 'ativo').order('name'),
    supabase.from('planejamentos').select('id, client_id, nome, ref_month, profile_id').eq('status', 'entregue').eq('apresentacao', ''),
    supabase.from('relatorios').select('id, client_id, ref_month, clients(strategist_id)').eq('status', 'pronto').gte('ref_month', '2026-12').is('reuniao_marcada_em', null),
  ]);
  const equipe: Pessoa[] = ((pf.data ?? []) as { id: string; name: string | null; nickname: string | null; email: string | null }[])
    .filter((p) => !FORA.test((p.name ?? '').trim()) && !FORA.test((p.nickname ?? '').trim()))
    .map((p) => ({ id: p.id, nome: writerName({ name: p.name || 'Equipe', nickname: p.nickname }), email: p.email }));
  const livres: Record<string, string[]> = {};
  for (const d of (disp.data ?? []) as { profile_id: string; dia: string }[]) (livres[d.profile_id] ??= []).push(d.dia);
  const pendentes: Pendente[] = [
    ...((pla.data ?? []) as { id: string; client_id: string; nome: string | null; ref_month: string; profile_id: string | null }[])
      .map((p) => ({ ref: `plan:${p.id}`, client_id: p.client_id, assunto: 'planejamento' as const, titulo: planTitle(p), dono: p.profile_id })),
    ...((rel.data ?? []) as unknown as { id: string; client_id: string; ref_month: string; clients: { strategist_id: string | null } | { strategist_id: string | null }[] | null }[])
      .map((r) => ({ ref: `rel:${r.id}`, client_id: r.client_id, assunto: 'relatorio' as const, titulo: `Relatório de ${monthLabel(r.ref_month).toLowerCase()}`, dono: one(r.clients)?.strategist_id ?? null })),
  ];
  return (
    <MarcarReuniaoView meId={v.real.id} hoje={hoje} equipe={equipe} livres={livres}
      reunioes={(marc.data ?? []) as ReuniaoMarcada[]} clientes={(cs.data ?? []) as { id: string; name: string; whatsapp: string | null }[]}
      pendentes={pendentes} agendaId={agendaId()} revisor={v.real.owner || v.real.sections.includes('alteracoes')} />
  );
}
