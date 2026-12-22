import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ymdOf, monthLabel } from './format';
import { pedidoTitle, TIPOS, tipoOf } from './pedidos-roteiro';
import { designTitle } from './design';
import { planTitle } from './planejamento';

/** Uma entrega da equipe para o cliente (fora os posts), para o histórico mês a mês na página do cliente. */
export type EntregaCliente = {
  key: string;
  tipo: string;
  titulo: string;
  quem: string;
  /** dia da entrega (AAAA-MM-DD, horário de SP) */
  dia: string;
  link?: string | null;
  /** texto guardado na entrega (ex.: perguntas e respostas do cliente, o que foi feito) */
  detalhe?: string | null;
};

const mes = (iso: string | null | undefined) => (iso ? ymdOf(iso) : '');

/** Tudo que foi entregue para o cliente (textos, artes, vídeos, perfil, planejamentos, relatórios e tarefas), mais recente primeiro. */
export async function loadEntregasCliente(supabase: SupabaseClient, clientId: string): Promise<EntregaCliente[]> {
  const [rot, des, vid, per, pla, rel, tar] = await Promise.all([
    supabase.from('roteiro_pedidos').select('id, tipo, quantidade, ref_month, material, nome, periodo_inicio, periodo_fim, assignee_name, delivered_at, doc_url, entrega_note')
      .eq('client_id', clientId).not('delivered_at', 'is', null).neq('status', 'cancelado'),
    supabase.from('design_pedidos').select('id, formato, formatos, publish_date, nome, designer_name, delivered_at, arte_url, entrega_note')
      .eq('client_id', clientId).not('delivered_at', 'is', null).neq('status', 'cancelado'),
    supabase.from('editora_pedidos').select('id, titulo, entregue_em, entrega_link, editora_id, editoras(nome)')
      .eq('client_id', clientId).eq('status', 'entregue').not('entregue_em', 'is', null),
    supabase.from('perfil_pedidos').select('id, nome, assignee_name, delivered_at, entrega_note')
      .eq('client_id', clientId).not('delivered_at', 'is', null).neq('status', 'cancelado'),
    supabase.from('planejamentos').select('id, nome, ref_month, assignee_name, delivered_at, doc_url, briefing')
      .eq('client_id', clientId).not('delivered_at', 'is', null).neq('status', 'cancelado'),
    supabase.from('relatorios').select('id, ref_month, reviewed_at, reviewed_by, slides_url')
      .eq('client_id', clientId).eq('status', 'pronto').not('reviewed_at', 'is', null),
    supabase.from('tarefas').select('id, titulo, assignee_name, delivered_at, updated_at, link, material_url, resultado, nota')
      .eq('client_id', clientId).eq('status', 'concluido'),
  ]);
  const out: EntregaCliente[] = [];
  for (const p of (rot.data ?? []) as Record<string, string | null>[])
    out.push({ key: `r:${p.id}`, tipo: TIPOS[tipoOf(p.tipo)].label, titulo: pedidoTitle(p as never), quem: p.assignee_name || '', dia: mes(p.delivered_at), link: p.doc_url || null, detalhe: p.entrega_note || null });
  for (const d of (des.data ?? []) as Record<string, unknown>[])
    out.push({ key: `d:${d.id}`, tipo: 'Arte', titulo: designTitle(d as never), quem: String(d.designer_name || ''), dia: mes(d.delivered_at as string), link: (d.arte_url as string) || null, detalhe: (d.entrega_note as string) || null });
  for (const v of (vid.data ?? []) as { id: string; titulo: string; entregue_em: string; entrega_link: string | null; editoras: { nome: string } | { nome: string }[] | null }[]) {
    const ed = Array.isArray(v.editoras) ? v.editoras[0] : v.editoras;
    out.push({ key: `v:${v.id}`, tipo: 'Vídeo', titulo: v.titulo || 'Vídeo editado', quem: ed?.nome?.split(' ')[0] || 'Edição', dia: mes(v.entregue_em), link: v.entrega_link });
  }
  for (const p of (per.data ?? []) as Record<string, string | null>[])
    out.push({ key: `pf:${p.id}`, tipo: 'Perfil', titulo: p.nome || 'Alteração no perfil', quem: p.assignee_name || '', dia: mes(p.delivered_at), detalhe: p.entrega_note || null });
  for (const p of (pla.data ?? []) as Record<string, string | null>[])
    out.push({ key: `p:${p.id}`, tipo: 'Planejamento', titulo: planTitle(p as never), quem: p.assignee_name || '', dia: mes(p.delivered_at), link: p.doc_url || null, detalhe: p.briefing || null });
  for (const r of (rel.data ?? []) as Record<string, string | null>[])
    out.push({ key: `rel:${r.id}`, tipo: 'Relatório', titulo: `Relatório de ${monthLabel(r.ref_month as string).toLowerCase()}`, quem: r.reviewed_by || '', dia: mes(r.reviewed_at), link: r.slides_url || null });
  for (const t of (tar.data ?? []) as Record<string, string | null>[])
    out.push({ key: `t:${t.id}`, tipo: 'Tarefa', titulo: t.titulo || 'Tarefa', quem: t.assignee_name || '', dia: mes(t.delivered_at || t.updated_at), link: t.material_url || t.link || null, detalhe: t.resultado || t.nota || null });
  return out.filter((e) => e.dia).sort((a, b) => b.dia.localeCompare(a.dia));
}
