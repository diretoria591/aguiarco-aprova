import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { teamMail } from '@/lib/team-mail';
import { EDICOES_TOKEN_RE } from '@/lib/edicoes';

/**
 * A editora entregou um vídeo (pela página dela, sem login): avisa por e-mail quem ficou com a demanda
 * de enviar ao cliente (ou de subir a alteração), para não ficar parado.
 * Só manda se o pedido foi mesmo entregue agora há pouco (não dá para usar para mandar e-mail à toa).
 */
export async function POST(req: NextRequest) {
  const { token, pedidoId } = (await req.json().catch(() => ({}))) as { token?: string; pedidoId?: string };
  if (!token || !EDICOES_TOKEN_RE.test(token) || !pedidoId || !/^[0-9a-f-]{36}$/i.test(pedidoId)) return NextResponse.json({ ok: false }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false });
  const { data: ed } = await admin.from('editoras').select('id, nome').eq('token', token).maybeSingle();
  if (!ed) return NextResponse.json({ ok: false }, { status: 404 });
  const { data: p } = await admin.from('editora_pedidos').select('id, cliente, titulo, status, entregue_em, entrega_link').eq('id', pedidoId).eq('editora_id', ed.id).maybeSingle();
  if (!p || p.status !== 'entregue' || !p.entregue_em || Date.now() - new Date(p.entregue_em).getTime() > 300000) return NextResponse.json({ ok: false });
  const { data: tars } = await admin.from('tarefas').select('id, profile_id, titulo, acao').eq('editora_pedido_id', p.id).eq('status', 'fazendo');
  const nome = String(ed.nome).split(' ')[0];
  await Promise.all(((tars ?? []) as { id: string; profile_id: string | null; titulo: string; acao: string | null }[]).filter((t) => t.profile_id).map((t) => teamMail(admin, t.profile_id, {
    tag: 'VÍDEO PRONTO', subject: `${nome} entregou o vídeo: ${p.cliente} · ${p.titulo}`,
    lead: `${nome} entregou o vídeo ${p.cliente} · ${p.titulo}. ${t.acao === 'enviar_cliente' ? 'Agora é com você: confira e envie para o cliente aprovar.' : 'Agora é com você: confira e suba a versão nova no post.'}`,
    extra: p.entrega_link ? `Vídeo: ${p.entrega_link}` : '',
    button: 'Abrir a demanda', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${t.id}`,
    foot: 'A demanda está nas suas demandas de hoje.', key: `edicao-entregue-${t.id}`,
  }).catch(() => null)));
  return NextResponse.json({ ok: true });
}
