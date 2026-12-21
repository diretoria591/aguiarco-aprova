import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { todayYMD } from '@/lib/format';
import { TYPES } from '@/lib/constants';
import { sendResendEmail } from '@/lib/ideias-email';
import { demandaEmail } from '@/lib/alteracoes-email';
import { addDays, etapasOf, isoWeekday, nextWorkday, prazoAviso, type Etapa } from '@/lib/alteracoes';
import type { PostFormat } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** A Vercel Cron manda "Authorization: Bearer <CRON_SECRET>". */
function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET ?? '';
  const got = req.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  if (secret.length < 16 || got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

type Row = Etapa & {
  alteracoes: {
    id: string; status: string; client_id: string; publish_date: string | null; request_text: string;
    forward_note: string; created_by_name: string; origem?: string;
    alteracao_etapas: Etapa[];
    posts: { title: string; format: string; version: number; internal_request_by?: string } | null;
    clients: { name: string } | null;
  } | null;
};

/**
 * Lembrete de prazo das alterações (dias úteis, de manhã, pela Vercel Cron).
 * Vai para quem está com a alteração quando o prazo é hoje ou o próximo dia útil
 * ("falta pouco") e no 1º dia útil de atraso. Diz o que o atraso causa para a próxima pessoa.
 * ?preview=1 mostra quem receberia, sem enviar.
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY não configurada.' }, { status: 500 });

  const today = todayYMD();
  if (isoWeekday(today) > 5) return NextResponse.json({ today, skipped: 'fim de semana' });
  // um e-mail por dia (pedido da Kim): o prazo já aparece no resumo do dia (para hoje, atrasadas, próximos prazos)
  if (process.env.LEMBRETE_ALTERACAO_EMAIL !== '1') return NextResponse.json({ today, skipped: 'vai no resumo do dia' });
  const preview = req.nextUrl.searchParams.get('preview') === '1';
  const site = (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin).replace(/\/$/, '');

  // último dia útil antes de hoje: quem venceu nele recebe o aviso de atraso (uma vez só)
  let prevWork = addDays(today, -1);
  while (isoWeekday(prevWork) > 5) prevWork = addDays(prevWork, -1);
  const soonLimit = nextWorkday([], today);

  const { data, error } = await admin.from('alteracao_etapas')
    .select('*, alteracoes!inner(id, status, origem, client_id, publish_date, request_text, forward_note, created_by_name, alteracao_etapas(*), posts(title, format, version, internal_request_by), clients(name))')
    .eq('status', 'fazendo')
    .eq('alteracoes.status', 'fazendo')
    .gte('due_date', prevWork)
    .lte('due_date', soonLimit);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const out: { to: string; client: string; due: string | null; tone: string; sent?: boolean; error?: string }[] = [];
  for (const et of (data ?? []) as Row[]) {
    const alt = et.alteracoes;
    if (!alt || !et.due_date) continue;
    // atrasadas: só no primeiro dia útil de atraso (não manda todo dia)
    if (et.due_date < today && et.due_date !== prevWork) continue;
    const nx = etapasOf(alt).find((e) => e.ordem > et.ordem && e.status !== 'feita') ?? null;
    const aviso = prazoAviso({ due: et.due_date, today, next: nx ? { name: nx.name, due: nx.due_date } : null, publish: alt.publish_date });
    if (!aviso || aviso.tone === 'ok') continue;
    const row = { to: et.name, client: alt.clients?.name ?? 'Cliente', due: et.due_date, tone: aviso.tone };
    if (!et.email) { out.push({ ...row, error: 'sem e-mail' }); continue; }
    if (preview) { out.push(row); continue; }
    try {
      const mail = demandaEmail({
        to: et.name, kind: 'vez', reminder: true, aviso,
        clientName: alt.clients?.name ?? 'Cliente', title: alt.posts?.title ?? '',
        format: TYPES[alt.posts?.format as PostFormat]?.label ?? alt.posts?.format ?? '', version: alt.posts?.version ?? 1,
        ask: alt.request_text, obs: alt.forward_note, obsBy: alt.created_by_name, due: et.due_date, publish: alt.publish_date,
        by: alt.created_by_name, next: nx?.name ?? null,
        internalBy: alt.origem === 'equipe' ? (alt.posts?.internal_request_by || alt.created_by_name) : null,
        url: `${site}/dashboard/demandas?cliente=${alt.client_id}`,
      });
      await sendResendEmail({ to: [et.email], ...mail }, `lembrete-${et.id}-${today}`);
      out.push({ ...row, sent: true });
    } catch (e) {
      out.push({ ...row, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NextResponse.json({ today, preview, total: out.length, lembretes: out });
}
