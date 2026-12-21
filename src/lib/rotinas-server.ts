import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { nowHM, todayYMD } from './format';
import { writerName } from './pedidos-roteiro';
import { teamMail } from './team-mail';
import { lembreteRepostWhatsapp } from './aviso-equipe';
import { conferirPasta, textoNovos } from './drive-novos';
import { MSG_DESTAQUES, ehDia, msgMaterial, prazoRotina, textoRotina, type Rotina } from './rotinas';

type Prof = { id: string; name: string; nickname: string | null; owner: boolean | null; does_scheduling: boolean | null; agenda_resto: boolean | null; agenda_clientes: string[] | null };
type Cli = { id: string; name: string; drive_url?: string | null; contact_name?: string | null };

/** Os clientes que cada pessoa agenda (quem pega "o resto" fica com os que ninguém pegou). */
function clientesQueAgenda(p: Prof, todos: Prof[], ativos: Cli[]): Cli[] {
  // os da lista dela + (se pega o resto) os que não estão na lista de ninguém
  const meus = new Set(p.agenda_clientes ?? []);
  const deOutros = new Set(todos.filter((x) => x.does_scheduling && x.id !== p.id).flatMap((x) => x.agenda_clientes ?? []));
  return ativos.filter((c) => meus.has(c.id) || (!!p.agenda_resto && !deOutros.has(c.id)));
}

/** Chamado a cada 10 minutos: cria as tarefas das rotinas de hoje, a partir da hora de cada uma. */
export async function gerarRotinas(supabase: SupabaseClient) {
  const hoje = todayYMD();
  const hm = nowHM();
  const { data: rs } = await supabase.from('rotinas').select('*').eq('ativo', true);
  const doDia = ((rs ?? []) as Rotina[]).filter((r) => ehDia(r, hoje));
  const avisos = await lembrar(supabase, doDia, hoje, hm);
  const devidas = doDia.filter((r) => hm >= r.hora);
  if (!devidas.length) return avisos;
  const { data: ja } = await supabase.from('tarefas').select('rotina_id').eq('rotina_data', hoje).in('rotina_id', devidas.map((r) => r.id));
  const feitas = new Set((ja ?? []).map((t) => t.rotina_id as string));
  const pendentes = devidas.filter((r) => !feitas.has(r.id));
  if (!pendentes.length) return avisos;

  const [{ data: ps }, { data: cs }] = await Promise.all([
    supabase.from('profiles').select('id, name, nickname, owner, does_scheduling, agenda_resto, agenda_clientes'),
    supabase.from('clients').select('id, name, drive_url, contact_name').eq('client_type', 'recorrente').eq('situacao', 'ativo').order('name'),
  ]);
  const pessoas = (ps ?? []) as Prof[];
  const ativos = (cs ?? []) as Cli[];
  const dono = pessoas.find((p) => p.owner);
  const out: string[] = [...avisos];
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
      ? clientes.map((c) => ({ ...base, ...textoRotina(r, { pessoa, clientes: [c.name], cliente: c.name }), client_id: c.id, msg_cliente: r.tipo === 'destaques' ? MSG_DESTAQUES : r.tipo === 'material' ? msgMaterial(c.contact_name) : '' }))
      : [{ ...base, ...textoRotina(r, { pessoa, clientes: clientes.map((c) => c.name), pastas: clientes.map((c) => ({ nome: c.name, url: c.drive_url ?? '' })) }), client_id: null, msg_cliente: '' }];
    // TikTok (Drive): a própria Duda manda a edição para a Brenda pela demanda
    if (r.tipo === 'tiktok_drive') for (const row of rows) Object.assign(row, { acao: 'direcionar_brenda' });
    // sazonais: o Aprova confere as pastas antes (uma por cliente). Sem vídeo novo em nenhuma, a demanda já nasce concluída ("Sem vídeos novos").
    let semNovos = false;
    if (r.tipo === 'sazonais' && rows.length === 1) {
      const row = rows[0] as Row & { status: string; nota?: string; delivered_at?: string };
      const comPasta = clientes.filter((c) => c.drive_url);
      const cs = await Promise.all(comPasta.map(async (c) => ({ c, res: await conferirPasta(supabase, r.id, c.drive_url!, c.id).catch(() => ({ ok: false as const })) })));
      const partes: string[] = [];
      let novosN = 0;
      let algumaNova = false;
      for (const { c, res } of cs) {
        if (!res.ok) partes.push(`${c.name}: hoje o Aprova não conseguiu ler a pasta do Drive. Confira manualmente: ${c.drive_url}`);
        else if (res.primeira) { algumaNova = true; partes.push(`${c.name}: primeira conferida (${res.total} vídeos hoje). Desta vez, mapeie a pasta toda. Das próximas vezes, vem só a lista dos vídeos novos.`); }
        else if (res.novos.length) { novosN += res.novos.length; partes.push(`${c.name}, o que chegou desde a última conferida:\n\n${textoNovos(res.novos)}`); }
        else partes.push(`${c.name}: sem vídeo novo.`);
      }
      const leu = cs.length > 0 && cs.every((x) => x.res.ok);
      if (!comPasta.length) {
        row.descricao += '\n\nAtenção: o cliente não tem a pasta do Drive cadastrada. Confira manualmente.';
      } else if (leu && !novosN && !algumaNova) {
        semNovos = true;
        Object.assign(row, { status: 'concluido', nota: 'Sem vídeos novos', delivered_at: new Date().toISOString(),
          descricao: `O Aprova conferiu as pastas do Drive às ${hm.replace(':', 'h')} (${comPasta.map((c) => c.name).join(' e ')}) e não tem vídeo novo desde a última conferida. Nada para fazer hoje.` });
      } else {
        if (novosN) row.titulo = `${row.titulo} · ${novosN} vídeo${novosN > 1 ? 's' : ''} novo${novosN > 1 ? 's' : ''}`;
        row.descricao += `\n\n${partes.join('\n\n')}`;
      }
    }
    const { error } = await supabase.from('tarefas').insert(rows);
    if (error) { out.push(`${r.tipo} ${p.name}: ${error.message}`); continue; }
    if (semNovos) { out.push(`${r.tipo} ${p.name}: sem vídeos novos`); continue; }
    // o repost (e a conferida do Drive) que ficou aberto sai: o de hoje vale no lugar
    // (os sazonais não: cada um tem a sua lista de vídeos novos)
    if (r.tipo === 'repost' || r.tipo === 'marcacoes' || r.tipo === 'drive' || r.tipo === 'material') {
      await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() })
        .eq('rotina_id', r.id).eq('status', 'fazendo').lt('rotina_data', hoje);
    }
    out.push(`${r.tipo} ${p.name}: ${rows.length}`);
    // repost e marcações são fixos todo dia: o e-mail vai só no lembrete (se não estiver feito); os outros avisam ao criar
    if (r.tipo === 'repost' || r.tipo === 'marcacoes') continue;
    const lead = r.tipo === 'tiktok' ? `Dia de subir no TikTok os posts do feed que combinam com o TikTok (${clientes.map((c) => c.name).join(', ')}).`
      : r.tipo === 'tiktok_drive' ? `Dia de olhar o Drive (${clientes.map((c) => c.name).join(', ')}) atrás de vídeos para editar no formato do TikTok e mandar para a Brenda.`
      : r.tipo === 'sazonais' ? `Hora de mapear os conteúdos sazonais no Drive (${clientes.map((c) => c.name).join(' e ')}) que ainda não foram publicados e escrever as legendas. Prazo: hoje, até as 15h. Ao clicar em Feito, vai para a Renata direcionar a edição.`
      : r.tipo === 'drive' ? `Hora de conferir os vídeos novos que o Felipe subiu no Drive (${clientes.map((c) => c.name).join(' e ')}) e separar os que são prioridade.`
      : r.tipo === 'material_direcionar' ? `Terça-feira: hora de transformar o material que os clientes mandaram ontem (${clientes.map((c) => c.name).join(', ')}) em conteúdo. Monte o que conseguir e direcione o resto para a Renata ou a Carol.`
      : r.tipo === 'material' ? `Segunda-feira: hora de perguntar aos clientes (${clientes.map((c) => c.name).join(', ')}) como foi o fim de semana e se têm material novo. A mensagem pronta está em cada demanda.`
      : r.tipo === 'comentarios' || r.tipo === 'comentarios_2' ? `Dia de responder os comentários dos posts (${clientes.map((c) => c.name).join(', ')}). Atenção ao tom de voz de cada cliente.`
      : r.tipo === 'overview' ? `Segunda-feira: hora de revisar se está tudo certo nos perfis (${clientes.map((c) => c.name).join(', ')}).`
      : `Hora de atualizar os destaques de ${clientes.map((c) => c.name).join(', ')}. Prazo: ${due.split('-').reverse().slice(0, 2).join('/')}.`;
    await teamMail(supabase, p.id, {
      tag: r.tipo === 'tiktok' || r.tipo === 'tiktok_drive' ? 'TIKTOK' : r.tipo === 'comentarios' || r.tipo === 'comentarios_2' ? 'COMENTÁRIOS' : r.tipo === 'sazonais' ? 'CONTEÚDOS SAZONAIS' : r.tipo === 'drive' ? 'VÍDEOS NO DRIVE' : r.tipo === 'overview' ? 'REVISÃO DOS PERFIS' : r.tipo === 'material' || r.tipo === 'material_direcionar' ? 'MATERIAL DA SEMANA' : 'DESTAQUES', subject: rows.length === 1 ? rows[0].titulo : r.tipo === 'material' ? `Perguntar o material novo da semana · ${rows.length} clientes` : `Atualizar os destaques · ${rows.length} clientes`,
      lead, button: 'Abrir o meu quadro', path: '/dashboard/demandas', foot: r.tipo === 'tiktok' || r.tipo === 'tiktok_drive' ? 'O passo a passo está na própria demanda. Não tem nada para o TikTok? Clique em "Nada novo para o TikTok".' : r.tipo === 'sazonais' ? 'O passo a passo está na própria demanda. Sem vídeos novos? Clique em "Sem vídeos novos" e ela já fica concluída.' : 'O passo a passo está na própria demanda. Quando terminar, clique em Feito.', key: `rotina-${r.id}-${hoje}`,
    }).catch(() => null);
  }
  return out;
}

/** Lembrete do repost, 30 min antes do fim do expediente, só se a demanda de hoje ainda estiver aberta (uma vez por dia). */
async function lembrar(supabase: SupabaseClient, rotinas: Rotina[], hoje: string, hm: string) {
  const min = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  const agora = rotinas.filter((r) => r.aviso && hm >= r.aviso && min(hm) - min(r.aviso) <= 60);
  if (!agora.length) return [];
  const { data } = await supabase.from('tarefas').select('id, titulo, profile_id, rotina_id')
    .eq('rotina_data', hoje).eq('status', 'fazendo').is('aviso_em', null).in('rotina_id', agora.map((r) => r.id));
  const out: string[] = [];
  for (const t of (data ?? []) as { id: string; titulo: string; profile_id: string; rotina_id: string }[]) {
    await supabase.from('tarefas').update({ aviso_em: new Date().toISOString() }).eq('id', t.id);
    // WhatsApp ligado e a pessoa tem número: vai só pelo WhatsApp (um e-mail por dia)
    const rot = agora.find((r) => r.id === t.rotina_id);
    const zap = await lembreteRepostWhatsapp(supabase, t.profile_id, t.id, rot?.client_ids ?? []).catch(() => false);
    if (!zap) await teamMail(supabase, t.profile_id, {
      tag: 'LEMBRETE', subject: 'Não esqueça: repostar nos stories hoje',
      lead: 'Faltam 30 minutos para o fim do seu expediente e o repost de hoje ainda não foi marcado como feito. Dá tempo: reposte nos stories o último post de cada cliente e clique em Feito.',
      button: 'Abrir a demanda', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${t.id}`, foot: 'Se já fez, é só clicar em Feito na demanda.', key: `lembrete-${t.id}`,
    }).catch(() => null);
    out.push(`lembrete ${t.titulo}`);
  }
  return out;
}
