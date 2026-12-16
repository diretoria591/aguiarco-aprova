import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { teamMail } from '@/lib/team-mail';
import { EDICOES_TOKEN_RE } from '@/lib/edicoes';

/**
 * A editora mandou mensagem num pedido (pela página dela, sem login): avisa por e-mail quem pediu a edição e a direção.
 * Só manda se a última mensagem do pedido é mesmo dela e é recente (não dá para usar para mandar e-mail à toa).
 */
export async function POST(req: NextRequest) {
  const { token, pedidoId } = (await req.json().catch(() => ({}))) as { token?: string; pedidoId?: string };
  if (!token || !EDICOES_TOKEN_RE.test(token) || !pedidoId || !/^[0-9a-f-]{36}$/i.test(pedidoId)) return NextResponse.json({ ok: false }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false });
  const { data: ed } = await admin.from('editoras').select('id, nome').eq('token', token).maybeSingle();
  if (!ed) return NextResponse.json({ ok: false }, { status: 404 });
  const { data: p } = await admin.from('editora_pedidos').select('id, cliente, titulo, criado_por').eq('id', pedidoId).eq('editora_id', ed.id).maybeSingle();
  if (!p) return NextResponse.json({ ok: false }, { status: 404 });
  const { data: m } = await admin.from('editora_mensagens').select('id, de, body, created_at').eq('pedido_id', p.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!m || m.de !== 'editora' || Date.now() - new Date(m.created_at).getTime() > 120000) return NextResponse.json({ ok: false });
  const { data: donos } = await admin.from('profiles').select('id').eq('owner', true);
  const para = [...new Set([p.criado_por as string | null, ...((donos ?? []) as { id: string }[]).map((d) => d.id)])].filter((x): x is string => !!x);
  const nome = String(ed.nome).split(' ')[0];
  await Promise.all(para.map((pid) => teamMail(admin, pid, {
    tag: 'MENSAGEM DA EDIÇÃO', subject: `${nome} escreveu: ${p.cliente} · ${p.titulo}`,
    lead: `${nome} mandou uma mensagem no pedido de edição ${p.cliente} · ${p.titulo}:`, extra: m.body,
    button: 'Responder no Aprova', path: `/dashboard/demandas?aba=pedi&conversa=edicao:${p.id}`,
    foot: 'Responda pelo Aprova: ela vê a resposta na página de edições dela.', key: `edicao-msg-${m.id}`,
  }).catch(() => null)));
  return NextResponse.json({ ok: true });
}
