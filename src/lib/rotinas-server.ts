import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { nowHM, todayYMD } from './format';
import { writerName } from './pedidos-roteiro';
import { teamMail } from './team-mail';
import { MSG_DESTAQUES, ehDia, prazoRotina, textoRotina, type Rotina } from './rotinas';

type Prof = { id: string; name: string; nickname: string | null; owner: boolean | null; does_scheduling: boolean | null; agenda_resto: boolean | null; agenda_clientes: string[] | null };
type Cli = { id: string; name: string };

/** Os clientes que cada pessoa agenda (quem pega "o resto" fica com os que ninguém pegou). */
function clientesQueAgenda(p: Prof, todos: Prof[], ativos: Cli[]): Cli[] {
  if (p.agenda_clientes?.length) return ativos.filter((c) => p.agenda_clientes!.includes(c.id));
  if (!p.agenda_resto) return [];
  const deOutros = new Set(todos.filter((x) => x.does_scheduling).flatMap((x) => x.agenda_clientes ?? []));
  return ativos.filter((c) => !deOutros.has(c.id));
}

/** Chamado a cada 10 minutos: cria as tarefas das rotinas de hoje, a partir da hora de cada uma. */
export async function gerarRotinas(supabase: SupabaseClient) {
  const hoje = todayYMD();
  const hm = nowHM();
  const { data: rs } = await supabase.from('rotinas').select('*').eq('ativo', true);
  const min = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  // o repost é um aviso na hora: se passou mais de 1 hora (expediente acabou), não cria mais naquele dia
  const devidas = ((rs ?? []) as Rotina[]).filter((r) => ehDia(r, hoje) && hm >= r.hora && (r.tipo !== 'repost' || min(hm) - min(r.hora) <= 60));
  if (!devidas.length) return [];
  const { data: ja } = await supabase.from('tarefas').select('rotina_id').eq('rotina_data', hoje).in('rotina_id', devidas.map((r) => r.id));
  const feitas = new Set((ja ?? []).map((t) => t.rotina_id as string));
  const pendentes = devidas.filter((r) => !feitas.has(r.id));
  if (!pendentes.length) return [];

  const [{ data: ps }, { data: cs }] = await Promise.all([
    supabase.from('profiles').select('id, name, nickname, owner, does_scheduling, agenda_resto, agenda_clientes'),
    supabase.from('clients').select('id, name').eq('client_type', 'recorrente').eq('situacao', 'ativo').order('name'),
  ]);
  const pessoas = (ps ?? []) as Prof[];
  const ativos = (cs ?? []) as Cli[];
  const dono = pessoas.find((p) => p.owner);
  const out: string[] = [];
  for (const r of pendentes) {
    const p = pessoas.find((x) => x.id === r.profile_id);
    if (!p) continue;
    const clientes = r.client_ids?.length ? ativos.filter((c) => r.client_ids.includes(c.id)) : clientesQueAgenda(p, pessoas, ativos);
    if (!clientes.length) continue;
    const pessoa = writerName(p);
    const due = prazoRotina(r, hoje);
    const base = { profile_id: p.id, assignee_name: p.name, due_date: due, status: 'fazendo', origem: 'rotina', rotina_id: r.id, rotina_data: hoje,
      created_by: dono?.id ?? null, created_by_name: dono?.name ?? 'Rotina do Aprova' };
    type Row = typeof base & { titulo: string; descricao: string; client_id: string | null; msg_cliente: string };
    const rows: Row[] = r.por_cliente
      ? clientes.map((c) => ({ ...base, ...textoRotina(r, { pessoa, clientes: [c.name], cliente: c.name }), client_id: c.id, msg_cliente: r.tipo === 'destaques' ? MSG_DESTAQUES : '' }))
      : [{ ...base, ...textoRotina(r, { pessoa, clientes: clientes.map((c) => c.name) }), client_id: null, msg_cliente: '' }];
    const { error } = await supabase.from('tarefas').insert(rows);
    if (error) { out.push(`${r.tipo} ${p.name}: ${error.message}`); continue; }
    // o repost de ontem que ficou aberto sai (o de hoje vale no lugar)
    if (r.tipo === 'repost') {
      await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() })
        .eq('rotina_id', r.id).eq('status', 'fazendo').lt('rotina_data', hoje);
    }
    // o aviso
    const lead = r.tipo === 'repost' ? `Faltam 30 minutos para o fim do seu expediente: hora de repostar nos stories o último post de ${clientes.length === 1 ? clientes[0].name : `cada um dos ${clientes.length} clientes`}.`
      : r.tipo === 'overview' ? `Segunda-feira: hora de revisar se está tudo certo nos perfis (${clientes.map((c) => c.name).join(', ')}).`
      : `Hora de atualizar os destaques de ${clientes.map((c) => c.name).join(', ')}. Prazo: ${due.split('-').reverse().slice(0, 2).join('/')}.`;
    await teamMail(supabase, p.id, {
      tag: r.tipo === 'repost' ? 'REPOST NOS STORIES' : r.tipo === 'overview' ? 'REVISÃO DOS PERFIS' : 'DESTAQUES', subject: rows.length === 1 ? rows[0].titulo : `Atualizar os destaques · ${rows.length} clientes`,
      lead, button: 'Abrir o meu quadro', path: '/dashboard/demandas', foot: 'O passo a passo está na própria demanda. Quando terminar, clique em Feito.', key: `rotina-${r.id}-${hoje}`,
    }).catch(() => null);
    out.push(`${r.tipo} ${p.name}: ${rows.length}`);
  }
  return out;
}
