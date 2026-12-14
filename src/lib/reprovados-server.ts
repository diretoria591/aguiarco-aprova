import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, currentMonth, monthLabel, nowHM, todayYMD } from './format';
import { teamMail } from './team-mail';

/**
 * Todo dia 3 (a partir das 9h): cada estrategista recebe uma demanda com os conteúdos que os clientes dela
 * reprovaram no mês anterior, com o motivo, para ter ciência do que o cliente não quer. Uma por pessoa e por mês;
 * sem reprovado no mês, não recebe nada.
 */
export async function gerarReprovados(supabase: SupabaseClient, agora = { hoje: todayYMD(), hm: nowHM() }) {
  if (Number(agora.hoje.slice(8, 10)) < 3 || agora.hm < '09:00') return [];
  const mes = addMonths(agora.hoje.slice(0, 7) || currentMonth(), -1);
  // mês no fuso da agência (UTC-3)
  const ini = `${mes}-01T03:00:00Z`, fim = `${addMonths(mes, 1)}-01T03:00:00Z`;
  const titulo = `Conteúdos que os seus clientes reprovaram · ${monthLabel(mes)}`;

  const { data: ps } = await supabase.from('posts').select('id, title, scheduled_date, decided_at, client_id, clients(name, strategist_id)')
    .eq('status', 'rejected').gte('decided_at', ini).lt('decided_at', fim).order('decided_at');
  type P = { id: string; title: string; scheduled_date: string | null; decided_at: string; client_id: string; clients: { name: string; strategist_id: string | null } | { name: string; strategist_id: string | null }[] | null };
  const posts = ((ps ?? []) as P[]).map((p) => ({ ...p, cli: Array.isArray(p.clients) ? p.clients[0] ?? null : p.clients }))
    .filter((p) => p.cli?.strategist_id);
  if (!posts.length) return [];

  const porPessoa = new Map<string, typeof posts>();
  for (const p of posts) porPessoa.set(p.cli!.strategist_id!, [...(porPessoa.get(p.cli!.strategist_id!) ?? []), p]);
  const { data: ja } = await supabase.from('tarefas').select('profile_id').eq('titulo', titulo).in('profile_id', [...porPessoa.keys()]);
  const feitas = new Set((ja ?? []).map((t) => t.profile_id as string));
  const pendentes = [...porPessoa.keys()].filter((id) => !feitas.has(id));
  if (!pendentes.length) return [];

  // motivo: o último comentário do cliente (reprovação ou o pedido de alteração que acabou declinado)
  const { data: cs } = await supabase.from('comments').select('post_id, content, created_at')
    .in('post_id', posts.map((p) => p.id)).eq('author_role', 'client').in('kind', ['rejection', 'adjustment']).order('created_at');
  const motivo = new Map<string, string>();
  for (const c of (cs ?? []) as { post_id: string; content: string }[]) motivo.set(c.post_id, String(c.content ?? '').replace(/^Reprovado:\s*/i, '').trim());

  const [{ data: profs }, { data: dono }] = await Promise.all([
    supabase.from('profiles').select('id, name, nickname').in('id', pendentes),
    supabase.from('profiles').select('id, name').eq('owner', true).limit(1).maybeSingle(),
  ]);
  const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://aguiarco-aprova.vercel.app').replace(/\/$/, '');
  const dm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'sem data');
  const out: string[] = [];
  for (const id of pendentes) {
    const p = ((profs ?? []) as { id: string; name: string; nickname: string | null }[]).find((x) => x.id === id);
    if (!p) continue;
    const lista = porPessoa.get(id)!;
    const nome = p.nickname || p.name.split(' ')[0];
    const porCliente = new Map<string, typeof lista>();
    for (const x of lista) porCliente.set(x.cli!.name, [...(porCliente.get(x.cli!.name) ?? []), x]);
    const blocos = [...porCliente.entries()].map(([cli, xs]) => [
      `${cli} (${xs.length}):`,
      ...xs.map((x) => `• ${x.title} · reprovado em ${dm(x.decided_at.slice(0, 10))}${motivo.get(x.id) ? ` · motivo: “${motivo.get(x.id)}”` : ' · sem motivo escrito'}`),
      `Ver no Aprova: ${site}/dashboard/clientes/${xs[0].client_id}`,
    ].join('\n'));
    const descricao = [
      `Oi, ${nome}! Estes são os conteúdos que os seus clientes reprovaram em ${monthLabel(mes).toLowerCase()}, com o motivo que deram.`,
      'Leia com atenção: é o que o cliente não quer ver. Use isso nos próximos calendários, roteiros e briefings.',
      '',
      ...blocos.flatMap((b) => [b, '']),
      'Quando terminar de ler, clique em "Li e estou ciente".',
    ].join('\n').trim();
    const { error } = await supabase.from('tarefas').insert({
      titulo, descricao, profile_id: id, assignee_name: p.name, due_date: agora.hoje, status: 'fazendo', origem: 'manual', acao: 'ciente',
      created_by: (dono as { id: string } | null)?.id ?? null, created_by_name: (dono as { name: string } | null)?.name ?? 'Aprova',
    });
    if (error) { out.push(`${p.name}: ${error.message}`); continue; }
    out.push(`${p.name}: ${lista.length} reprovado(s)`);
    await teamMail(supabase, id, {
      tag: 'REPROVADOS DO MÊS', subject: titulo,
      lead: `${lista.length === 1 ? '1 conteúdo foi reprovado' : `${lista.length} conteúdos foram reprovados`} pelos seus clientes em ${monthLabel(mes).toLowerCase()}. A lista, com o motivo de cada um, está na demanda.`,
      button: 'Abrir o meu quadro', path: '/dashboard/demandas', foot: 'Leia e clique em "Li e estou ciente".', key: `reprovados-${id}-${mes}`,
    }).catch(() => null);
  }
  return out;
}
