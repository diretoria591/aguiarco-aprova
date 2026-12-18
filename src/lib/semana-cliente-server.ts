import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './alteracoes';
import { semanaDe, dm, type SemanaDados } from './semana-cliente';
import type { PostFormat } from './types';

const FORMAT_LABEL: Record<string, string> = {
  foto: 'Foto', video: 'Vídeo', reels: 'Reels', carrossel: 'Carrossel', arte: 'Arte', stories: 'Stories', destaque: 'Destaque', texto: 'Texto',
};
type Post = { id: string; title: string; format: PostFormat; status: string; scheduled_date: string | null; sent_at: string | null; approved_at: string | null; scheduled_at: string | null; is_roteiro: boolean | null };

/** "Reels 06/12" (formato + data de publicação); sem data, o título. */
const GENERICO = /^(reels?|carrossel|arte|feed|foto|v[ií]deo|stories|story|post)\b/i;
const rotulo = (p: Post) => {
  const t = (p.title ?? '').trim();
  // nome próprio do conteúdo ("Comunicado de recesso") vale mais que "Arte 20/12"
  if (t && !GENERICO.test(t)) return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
  return p.scheduled_date ? `${FORMAT_LABEL[p.format] ?? 'Post'} ${dm(p.scheduled_date)}` : t || FORMAT_LABEL[p.format] || 'Post';
};
const curto = (s: string, n = 90) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
/** Título interno sem o nome do cliente e sem "⚠️ Prioridade ·". */
const limpo = (t: string, cliente: string) => {
  const c = cliente.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return t.replace(/⚠️\s*Prioridade\s*·\s*/i, '').replace(new RegExp(`^${c}\\s*[·|-]\\s*`, 'i'), '').replace(new RegExp(`\\s*[·|-]\\s*${c}$`, 'i'), '').trim();
};

/** Tudo da semana (segunda a domingo de `ref`) de um cliente, para o texto de sexta. */
export async function loadSemana(supabase: SupabaseClient, clientId: string, ref: string): Promise<{ cliente: string; semana: [string, string]; dados: SemanaDados }> {
  const [seg, dom] = semanaDe(ref);
  const ini = new Date(`${seg}T03:00:00Z`).toISOString();
  const fim = new Date(`${addDays(dom, 1)}T03:00:00Z`).toISOString();
  const [proxIni, proxFim] = [addDays(seg, 7), addDays(seg, 13)];
  const { data: cli } = await supabase.from('clients').select('name').eq('id', clientId).maybeSingle();
  const cliente = (cli as { name: string } | null)?.name ?? 'Cliente';

  const [posts, alts, rots, des, tars, reun, vids, rotsProx, desProx, tarsProx] = await Promise.all([
    supabase.from('posts').select('id, title, format, status, scheduled_date, sent_at, approved_at, scheduled_at, is_roteiro').eq('client_id', clientId)
      .or(`approved_at.gte.${ini},sent_at.gte.${ini},status.in.(pending,adjustment_requested,interno)`),
    supabase.from('alteracoes').select('post_id, request_text, status, created_at').eq('client_id', clientId).neq('status', 'cancelada').order('created_at', { ascending: false }),
    supabase.from('roteiro_pedidos').select('tipo, nome, quantidade').eq('client_id', clientId).neq('status', 'cancelado').gte('delivered_at', ini).lt('delivered_at', fim),
    supabase.from('design_pedidos').select('nome, formato').eq('client_id', clientId).neq('status', 'cancelado').is('passado_para', null).gte('delivered_at', ini).lt('delivered_at', fim),
    supabase.from('tarefas').select('titulo, rotinas(tipo)').eq('client_id', clientId).eq('status', 'concluido').gte('delivered_at', ini).lt('delivered_at', fim),
    supabase.from('reuniao_rascunhos').select('titulo').eq('client_id', clientId).eq('status', 'concluido').gte('concluido_em', seg).lte('concluido_em', dom),
    supabase.from('editora_entregas').select('id', { count: 'exact', head: true }).ilike('cliente', cliente).gte('created_at', ini).lt('created_at', fim),
    supabase.from('roteiro_pedidos').select('tipo, nome, quantidade').eq('client_id', clientId).eq('status', 'fazendo').gte('due_date', proxIni).lte('due_date', proxFim),
    supabase.from('design_pedidos').select('nome, formato').eq('client_id', clientId).in('status', ['aguardando', 'fazendo']).is('passado_para', null).gte('due_date', proxIni).lte('due_date', proxFim),
    supabase.from('tarefas').select('titulo').eq('client_id', clientId).eq('status', 'fazendo').is('rotina_id', null).gte('due_date', proxIni).lte('due_date', proxFim),
  ]);

  const ps = ((posts.data ?? []) as Post[]).filter((p) => !p.is_roteiro);
  const altRows = (alts.data ?? []) as { post_id: string | null; request_text: string | null; status: string; created_at: string }[];
  const altDe = (id: string) => altRows.filter((a) => a.post_id === id);
  const porData = (a: Post, b: Post) => (a.scheduled_date ?? '9').localeCompare(b.scheduled_date ?? '9');

  const aprovados = ps.filter((p) => p.status === 'approved' && p.approved_at && p.approved_at >= ini && p.approved_at < fim).sort(porData)
    .map((p) => ({ label: rotulo(p), scheduled: !!p.scheduled_at, ajustado: altDe(p.id).some((a) => a.created_at < p.approved_at!) }));
  const enviados = ps.filter((p) => p.status === 'pending' && p.sent_at && p.sent_at >= ini && p.sent_at < fim).sort(porData).map(rotulo);
  const ajustando = ps.filter((p) => p.status === 'adjustment_requested' || (p.status === 'interno' && altDe(p.id).some((a) => ['fazendo', 'revisao'].includes(a.status)))).sort(porData)
    .map((p) => ({ label: rotulo(p), pedido: curto(altDe(p.id)[0]?.request_text ?? '') }));
  const esperando = ps.filter((p) => p.status === 'pending').length;

  type Rot = { tipo: string; nome: string | null; quantidade: number };
  const nomeRot = (r: Rot) => limpo(r.nome?.trim() || ({ roteiro: 'Roteiros', copy: 'Copy', legenda: 'Legendas', texto: 'Texto', stories: 'Direcionamento de stories' } as Record<string, string>)[r.tipo] || 'Texto', cliente);
  const nomeDes = (d: { nome: string | null; formato: string | null }) => limpo(d.nome?.trim() || `Arte (${d.formato ?? 'post'})`, cliente);
  const tarefasFeitas = (tars.data ?? []) as { titulo: string; rotinas: { tipo: string } | { tipo: string }[] | null }[];
  const tipoRot = (t: (typeof tarefasFeitas)[number]) => (Array.isArray(t.rotinas) ? t.rotinas[0]?.tipo : t.rotinas?.tipo) ?? null;
  const unico = (xs: string[]) => [...new Set(xs.filter(Boolean))];

  const feitos = unico([
    ...((rots.data ?? []) as Rot[]).map(nomeRot),
    ...((des.data ?? []) as { nome: string | null; formato: string | null }[]).map(nomeDes),
    ...tarefasFeitas.filter((t) => !tipoRot(t)).map((t) => limpo(t.titulo, cliente)),
    ...((reun.data ?? []) as { titulo: string }[]).map((r) => limpo(r.titulo, cliente)),
  ]);
  const proxima = unico([
    ...((rotsProx.data ?? []) as Rot[]).map(nomeRot),
    ...((desProx.data ?? []) as { nome: string | null; formato: string | null }[]).map(nomeDes),
    ...((tarsProx.data ?? []) as { titulo: string }[]).map((t) => limpo(t.titulo, cliente)),
  ]);

  return {
    cliente, semana: [seg, dom],
    dados: { aprovados, enviados, ajustando, feitos, destaques: tarefasFeitas.some((t) => tipoRot(t) === 'destaques'), videos: vids.count ?? 0, proxima, esperando },
  };
}
