import type { Metadata } from 'next';
import { requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { addMonths, currentMonth, todayYMD } from '@/lib/format';
import { allowedSections } from '@/lib/sections';
import type { PontoRegistro } from '@/lib/ponto';
import type { TeamRole } from '@/lib/types';
import { PontoView } from './ponto-view';

export const metadata: Metadata = { title: 'Ponto' };
export const dynamic = 'force-dynamic';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Bater ponto (início, almoço e fim) e, para a dona, o ponto de todo mundo no mês. */
export default async function PontoPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const v = await requireSection('ponto');
  const sp = await searchParams;
  const month = sp.mes && MONTH.test(sp.mes) ? sp.mes : currentMonth();
  const start = `${month}-01`;
  const end = `${addMonths(month, 1)}-01`;
  const owner = v.real.owner;

  const supabase = await createClient();
  let q = supabase.from('ponto_registros').select('id, profile_id, tipo, at, dia, ajustado')
    .gte('dia', start).lt('dia', end).order('at');
  // a pessoa vê só o próprio ponto (o banco também garante); a dona vê todo mundo
  if (!owner) q = q.eq('profile_id', v.real.id);
  const { data, error } = await q;
  const missing = !!error && /does not exist|schema cache|relation/i.test(error.message);

  // a dona vê quem tem a aba Ponto (e quem já bateu no mês)
  let people: { id: string; name: string }[] = [{ id: v.real.id, name: v.real.name }];
  if (owner) {
    const { data: profs } = await supabase.from('profiles').select('id, name, role, owner, sections').order('name');
    const rows = (data ?? []) as PontoRegistro[];
    people = ((profs ?? []) as { id: string; name: string | null; role: TeamRole | null; owner: boolean | null; sections: string[] | null }[])
      .filter((p) => (!p.owner && allowedSections({ owner: false, sections: p.sections, role: p.role ?? 'team' }).includes('ponto'))
        || rows.some((r) => r.profile_id === p.id))
      .map((p) => ({ id: p.id, name: p.name || 'Sem nome' }));
  }

  return (
    <PontoView
      rows={(data ?? []) as PontoRegistro[]}
      error={error ? (missing ? 'A aba Ponto ainda não foi ativada no banco. Rode o arquivo supabase/migrations/2026-12-01_ponto.sql no SQL Editor do Supabase.' : `Não foi possível carregar: ${error.message}`) : null}
      month={month} today={todayYMD()} owner={owner} people={people}
      canPunch={v.real.id === v.view.id && v.real.sections.includes('ponto') && !owner}
    />
  );
}
