import { requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { countStatuses } from '@/lib/constants';
import { addMonths, currentMonth, planMonth } from '@/lib/format';
import type { ActivityLog, Client, PostStatus } from '@/lib/types';
import { DashboardHome, type ClientCard } from './dashboard-home';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requireSection('clientes');
  const sp = await searchParams;
  const now = currentMonth();
  // mês mostrado: o atual (vira sozinho no dia 1) ou outro escolhido nas setas
  const month = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) && sp.mes >= addMonths(now, -12) && sp.mes <= addMonths(now, 3) ? sp.mes : now;
  const supabase = await createClient();
  const [clientsRes, postsRes, recentRes] = await Promise.all([
    supabase.from('clients').select('*').order('name'),
    supabase
      .from('posts')
      .select('client_id,status,sent_at,scheduled_date,post_media(file_url,file_type,order_index)')
      .order('sent_at', { ascending: false }),
    supabase
      .from('activity_logs')
      .select('*, clients(name), posts(title)')
      .in('type', ['acesso', 'aprovado', 'ajustes', 'reprovado', 'comentario_cliente'])
      .order('created_at', { ascending: false })
      .limit(12),
  ]);

  type Row = { client_id: string; status: PostStatus; sent_at: string; scheduled_date: string | null; post_media: { file_url: string; file_type: string; order_index: number }[] };
  const posts = (postsRes.data ?? []) as Row[];

  const clients: ClientCard[] = ((clientsRes.data ?? []) as Client[]).map((c) => {
    const all = posts.filter((p) => p.client_id === c.id);
    // só conta o que é do mês (pela data de publicação; sem data, pelo envio)
    const mine = all.filter((p) => planMonth(p) === month);
    // de meses anteriores, só o que ainda está em aberto (aguardando o cliente ou em ajuste)
    const openBefore = month === now
      ? all.filter((p) => planMonth(p) < month && (p.status === 'pending' || p.status === 'adjustment_requested' || p.status === 'interno')).length
      : 0;
    const cover = mine
      .flatMap((p) => [...p.post_media].sort((a, b) => a.order_index - b.order_index))
      .find((m) => m.file_type.startsWith('image/') || m.file_type.startsWith('cover/image/'));
    return { ...c, counts: countStatuses(mine), cover: cover?.file_url ?? null, openBefore };
  });

  return (
    <DashboardHome
      clients={clients}
      month={month}
      now={now}
      recent={(recentRes.data ?? []) as ActivityLog[]}
      error={clientsRes.error?.message ?? null}
    />
  );
}
