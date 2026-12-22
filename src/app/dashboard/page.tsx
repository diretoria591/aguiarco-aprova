import { requireSection } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { countStatuses } from '@/lib/constants';
import { addMonths, currentMonth, planMonth, todayYMD } from '@/lib/format';
import { contaNaMeta, entregaStatus, monthProgress } from '@/lib/entregas';
import { saudeCliente } from '@/lib/saude-cliente';
import { writerName } from '@/lib/pedidos-roteiro';
import type { ActivityLog, Client, PostStatus } from '@/lib/types';
import { DashboardHome, type ClientCard } from './dashboard-home';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const viewer = await requireSection('clientes');
  const meId = viewer.real.id;
  const sp = await searchParams;
  const now = currentMonth();
  // mês mostrado: o atual (vira sozinho no dia 1) ou outro escolhido nas setas
  const month = sp.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) && sp.mes >= addMonths(now, -12) && sp.mes <= addMonths(now, 3) ? sp.mes : now;
  const supabase = await createClient();
  const [clientsRes, postsRes, recentRes, profsRes] = await Promise.all([
    supabase.from('clients').select('*').order('name'),
    supabase
      .from('posts')
      .select('client_id,status,format,sent_at,scheduled_date,post_media(file_url,file_type,order_index)')
      .order('sent_at', { ascending: false }),
    supabase
      .from('activity_logs')
      .select('*, clients(name), posts(title)')
      .in('type', ['acesso', 'aprovado', 'ajustes', 'reprovado', 'comentario_cliente'])
      .order('created_at', { ascending: false })
      .limit(12),
    // responsável (estrategista) de cada cliente, para a lista
    supabase.from('profiles').select('id, name, nickname'),
  ]);
  // bate-papo geral de cada cliente: mensagens que a pessoa ainda não leu
  const { data: msgs } = await supabase.from('cliente_mensagens').select('client_id, author_id, read_by')
    .gte('created_at', new Date(Date.now() - 90 * 86400e3).toISOString()).neq('author_id', meId);
  const novas = new Map<string, number>();
  for (const m of (msgs ?? []) as { client_id: string; author_id: string | null; read_by: string[] | null }[]) {
    if (!(m.read_by ?? []).includes(meId)) novas.set(m.client_id, (novas.get(m.client_id) ?? 0) + 1);
  }
  const nomes = new Map(((profsRes.data ?? []) as { id: string; name: string | null; nickname: string | null }[]).map((p) => [p.id, writerName({ name: p.name || 'Equipe', nickname: p.nickname })]));
  const progress = monthProgress(month, todayYMD());

  type Row = { client_id: string; status: PostStatus; format: string; sent_at: string; scheduled_date: string | null; post_media: { file_url: string; file_type: string; order_index: number }[] };
  const posts = (postsRes.data ?? []) as Row[];

  // quem só vê alguns clientes (ex.: a Renata, só a Suzane)
  const so = viewer.view.clientes;
  const clients: ClientCard[] = ((clientsRes.data ?? []) as Client[]).filter((c) => !so || so.includes(c.id)).map((c) => {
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
    const counts = countStatuses(mine);
    // lista de clientes: saúde (só com o que já existe) e dados da ficha
    const pendentes = all.filter((p) => p.status === 'pending');
    // na meta só entra o que o contrato conta (sem stories; contrato só de vídeos: só Reels)
    const cm = countStatuses(mine.filter((p) => contaNaMeta(c, p.format)));
    const totalMes = cm.pendente + cm.ajustes + cm.aprovado;
    const ritmo = entregaStatus({ metaMin: c.meta_posts_min ?? null, metaMax: c.meta_posts_max ?? null, delivered: cm.aprovado, inProgress: cm.pendente + cm.ajustes }, progress);
    const lista = {
      responsavel: c.strategist_id ? nomes.get(c.strategist_id) ?? '' : '',
      aguardando: pendentes.length,
      totalMes,
      saude: saudeCliente({
        pontual: c.client_type === 'pontual',
        pendentesDesde: pendentes.map((p) => p.sent_at).filter(Boolean),
        ajustesAbertos: all.filter((p) => p.status === 'adjustment_requested').length,
        totalMes, metaMin: c.meta_posts_min ?? null, abaixoDoContrato: ritmo.status === 'atrasado',
        lastAccess: c.last_accessed_at,
      }),
    };
    return { ...c, counts, cover: cover?.file_url ?? null, openBefore, lista, novasConversa: novas.get(c.id) ?? 0 };
  });

  return (
    <DashboardHome
      clients={clients}
      month={month}
      now={now}
      recent={((recentRes.data ?? []) as ActivityLog[]).filter((a) => !so || so.includes(a.client_id))}
      error={clientsRes.error?.message ?? null}
    />
  );
}
