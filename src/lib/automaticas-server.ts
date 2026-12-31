import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, monthName, todayYMD } from './format';
import { dayLabel } from './alteracoes';
import { writerName, type DepoisDesign } from './pedidos-roteiro';
import { teamMail } from './team-mail';
import { loadCarga } from './carga-server';
import type { Carga } from './carga';
import { AUTO_PADRAO_DESDE, briefingAuto, cicloPadrao, nomeAuto, planejar, type AutoCiclo, type AutoDemanda, type PlanoItem } from './automaticas';

type Prof = { id: string; name: string; nickname: string | null; delivery_days: number[] | null; owner: boolean | null };
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/** Garante os ciclos da regra padrão dos próximos meses: calendários a partir de março de 2027, roteiros (um mês antes) a partir de abril. */
export async function garantirCiclos(supabase: SupabaseClient, hoje = todayYMD()) {
  const mes = hoje.slice(0, 7);
  const refs = [1, 2, 3].map((k) => addMonths(mes, k));
  const novos = [
    ...refs.filter((r) => r >= AUTO_PADRAO_DESDE).map((r) => cicloPadrao(r, 'calendario')),
    ...refs.filter((r) => r > AUTO_PADRAO_DESDE).map((r) => cicloPadrao(r, 'roteiros')),
  ];
  if (!novos.length) return;
  await supabase.from('auto_ciclos').upsert(novos, { onConflict: 'ref_month,periodo_ini,so', ignoreDuplicates: true });
}

export async function carregarBase(supabase: SupabaseClient) {
  const [autos, profs] = await Promise.all([
    supabase.from('auto_demandas').select('*'),
    supabase.from('profiles').select('id, name, nickname, delivery_days, owner'),
  ]);
  const pessoas = (profs.data ?? []) as Prof[];
  const dias = new Map(pessoas.map((p) => [p.id, p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]]));
  return { autos: (autos.data ?? []) as AutoDemanda[], pessoas, diasDe: (id: string) => dias.get(id) ?? [1, 2, 3, 4, 5] };
}

/** Cria as demandas de um ciclo (uma vez só). Volta quantas criou. */
export async function criarCiclo(supabase: SupabaseClient, ciclo: AutoCiclo, hoje = todayYMD()) {
  const { autos, pessoas, diasDe } = await carregarBase(supabase);
  const { data: cl } = await supabase.from('clients').select('id, name, meta_obs, meta_posts_min, meta_posts_max');
  type Cli = { id: string; name: string; meta_obs: string | null; meta_posts_min: number | null; meta_posts_max: number | null };
  const info = new Map(((cl ?? []) as Cli[]).map((c) => [c.id, c]));
  const clientes = new Map([...info.values()].map((c) => [c.id, c.name]));
  const nome = new Map(pessoas.map((p) => [p.id, writerName(p)]));
  const dono = pessoas.find((p) => p.owner);
  const meus = autos.filter((a) => clientes.has(a.client_id));
  // o que cada pessoa já tem por dia (outras demandas e ciclos que já subiram)
  const carga = await loadCarga(supabase, [...meus.map((a) => a.profile_id ?? ''), ...meus.map((a) => a.designer_id ?? '')]).catch((): Carga => ({ max: {}, dias: {} }));
  const plano = planejar(ciclo, meus, diasDe, hoje > ciclo.sobe_em ? hoje : ciclo.sobe_em, (id) => carga.dias[id] ?? {});
  const mes = monthName(ciclo.ref_month).toLowerCase();
  const periodo = ciclo.fracao < 1 ? `${dm(ciclo.periodo_ini)} a ${dm(ciclo.periodo_fim)}` : mes;
  const rotPeriodo = ciclo.fracao < 1 ? `${dm(ciclo.periodo_ini)} a ${dm(ciclo.periodo_fim)}` : mes;
  // o que cada cliente pediu de alteração ou reprovou nos últimos 45 dias (vai no briefing, para não ter retrabalho)
  const pedidos = await pedidosDoCliente(supabase, [...new Set(plano.map((it) => it.auto.client_id))], hoje).catch(() => new Map<string, string[]>());
  const rows = plano.map((it: PlanoItem) => {
    const a = it.auto;
    const cal = a.tipo === 'calendario';
    const cli = clientes.get(a.client_id) ?? 'Cliente';
    const des = cal && a.designer_id && it.arte ? a.designer_id : null;
    const depois: DepoisDesign | null = des ? {
      profile_id: des, designer_name: nome.get(des) ?? 'Design', formatos: ['feed', 'carrossel'], publish_date: ciclo.periodo_ini,
      due_date: it.arte!, observacoes: `Fazer as artes do calendário de conteúdo de ${clientes.get(a.client_id) ?? 'cliente'} (${periodo}). Siga as copies, os formatos e as datas que estão no documento do calendário (link acima). Quando terminar, cole o link das artes (Canva ou Drive) e entregue para a Kim e o João conferirem.`, design_id: null,
    } : null;
    const ci = info.get(a.client_id);
    const pessoa = nome.get(a.profile_id!) ?? '';
    return {
      tipo: cal ? 'texto' : 'roteiro', client_id: a.client_id, profile_id: a.profile_id, assignee_name: pessoa,
      quantidade: it.quantidade, ref_month: ciclo.ref_month, due_date: it.texto, parte: it.parte,
      nome: nomeAuto({ ...ciclo, tipo: a.tipo, parte: it.parte, partes: it.partes }),
      briefing: briefingAuto({
        tipo: a.tipo, pessoa, cliente: cli, ref_month: ciclo.ref_month, periodo_ini: ciclo.periodo_ini, periodo_fim: ciclo.periodo_fim, fracao: Number(ciclo.fracao),
        metaObs: (cal && a.meta_texto) || ci?.meta_obs, metaPosts: ci?.meta_posts_max, metaPostsMin: ci?.meta_posts_min, quantidade: it.quantidade, parte: it.parte, partes: it.partes,
        grupo: a.nome || undefined, obs: a.obs || undefined, designer: depois?.designer_name, arteDue: depois?.due_date,
        recado: cal ? ciclo.recado || undefined : undefined,
        pedidos: pedidos.get(a.client_id),
      }),
      material: '', peer: false, created_by: dono?.id ?? null, created_by_name: dono?.name ?? 'Demanda automática',
      auto_id: a.id, ciclo_id: ciclo.id, ...(depois ? { depois } : {}),
    };
  });
  if (rows.length) {
    const { error } = await supabase.from('roteiro_pedidos').upsert(rows, { onConflict: 'auto_id,ciclo_id,parte', ignoreDuplicates: true });
    if (error) throw error;
  }
  await supabase.from('auto_ciclos').update({ criado_em: new Date().toISOString(), criado_n: rows.length }).eq('id', ciclo.id);
  // um e-mail por pessoa, com o resumo (e não um por demanda)
  const porPessoa = new Map<string, PlanoItem[]>();
  for (const it of plano) porPessoa.set(it.auto.profile_id!, [...(porPessoa.get(it.auto.profile_id!) ?? []), it]);
  await Promise.all([...porPessoa].map(([pid, its]) => {
    const cals = its.filter((i) => i.auto.tipo === 'calendario');
    const rots = its.filter((i) => i.auto.tipo !== 'calendario');
    const faixa = (l: PlanoItem[]) => { const d = l.map((i) => i.texto).sort(); return d[0] === d[d.length - 1] ? dm(d[0]) : `${dm(d[0])} a ${dm(d[d.length - 1])}`; };
    const partesTxt = [
      cals.length ? `${cals.length} calendário${cals.length > 1 ? 's' : ''} de conteúdo (${periodo}), prazos de ${faixa(cals)}` : '',
      rots.length ? `${rots.reduce((n, i) => n + i.quantidade, 0)} roteiros (${rotPeriodo}) em ${rots.length} parte${rots.length > 1 ? 's' : ''}, prazos de ${faixa(rots)}` : '',
    ].filter(Boolean);
    return teamMail(supabase, pid, {
      tag: 'DEMANDAS DO MÊS', subject: `Demandas automáticas de ${mes}: ${its.length}`,
      lead: `${cals.length && ciclo.recado ? `${ciclo.recado} ` : ''}Chegaram as demandas do mês: ${partesTxt.join(' e ')}.`,
      extra: [...its].sort((x, y) => x.texto.localeCompare(y.texto)).map((i) => `• ${dm(i.texto)} · ${i.auto.nome || clientes.get(i.auto.client_id)} · ${i.auto.tipo === 'calendario' ? 'calendário' : `${i.quantidade} roteiros${i.partes > 1 ? ` (parte ${i.parte + 1}/${i.partes})` : ''}`}`).join('\n'),
      button: 'Abrir o meu quadro', path: '/dashboard/demandas',
      foot: 'Os prazos já estão espalhados pelos seus dias de entrega. Os calendários, ao serem entregues com o link, vão sozinhos para a designer.',
      key: `auto-${ciclo.id}-${pid}`,
    }).catch(() => null);
  }));
  return rows.length;
}

/**
 * Alterações e reprovações do cliente nos últimos 45 dias (comentários dele nos posts), as mais recentes primeiro,
 * reprovações antes. Até 8 por cliente: "Reels 15/12 · Muito além de… → Reprovado: não achei criativo".
 */
export async function pedidosDoCliente(supabase: SupabaseClient, clientIds: string[], hoje = todayYMD()) {
  const out = new Map<string, string[]>();
  if (!clientIds.length) return out;
  const desde = new Date(`${hoje}T12:00:00Z`);
  desde.setUTCDate(desde.getUTCDate() - 45);
  const { data, error } = await supabase.from('comments')
    .select('kind, content, created_at, post_id, posts!inner(client_id, title)')
    .eq('author_role', 'client').in('kind', ['adjustment', 'rejection'])
    .in('posts.client_id', clientIds).gte('created_at', desde.toISOString())
    .order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  type Row = { kind: string; content: string; post_id: string; posts: { client_id: string; title: string } | { client_id: string; title: string }[] };
  const site = (process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/$/, '');
  const corta = (t: string, n: number) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
  const rows = ((data ?? []) as Row[]).map((r) => ({ ...r, post: Array.isArray(r.posts) ? r.posts[0] : r.posts })).filter((r) => r.post && r.content?.trim());
  rows.sort((a, b) => Number(b.kind === 'rejection') - Number(a.kind === 'rejection'));
  for (const r of rows) {
    const l = out.get(r.post.client_id) ?? [];
    if (l.length >= 8) continue;
    // quem recebe escreve o texto: entra só o que o cliente pediu de copy (o visual fica com o design)
    const so = soCopy(r.content.replace(/^Reprovado:\s*/i, ''));
    if (!so && r.kind !== 'rejection') continue;
    const txt = corta(so || r.content.replace(/^Reprovado:\s*/i, ''), 220);
    l.push(`${corta(r.post.title || 'Post', 60)} → ${r.kind === 'rejection' ? `Reprovado: ${txt}` : txt}${site ? ` ${site}/dashboard/post/${r.post_id}` : ''}`);
    out.set(r.post.client_id, l);
  }
  return out;
}

/** Chamado a cada 10 minutos: sobe os ciclos que começam hoje (ou que ficaram para trás sem subir). */
export async function gerarAutomaticas(supabase: SupabaseClient) {
  const hoje = todayYMD();
  await garantirCiclos(supabase, hoje);
  // os que pedem revisão antes (esperar_ok) só sobem pelo botão "Subir agora"
  const { data } = await supabase.from('auto_ciclos').select('*').is('criado_em', null).eq('esperar_ok', false).lte('sobe_em', hoje).or(`texto_fim.gte.${hoje},roteiro_fim.gte.${hoje}`).order('ref_month').order('periodo_ini');
  const out: { ciclo: string; n: number }[] = [];
  for (const c of (data ?? []) as AutoCiclo[]) out.push({ ciclo: `${c.ref_month} ${c.periodo_ini}`, n: await criarCiclo(supabase, c, hoje) });
  return out;
}

/* Palavras que indicam pedido de texto (copy) ou de visual (design/edição). */
const COPY = /\b(texto|copy|legenda|frase|palavra|escrev|chamada|cta|t[íi]tulo|mensagem|comunica|narrativ|tom\b|falar|fala\b|dizer|diga|termo|express|idioma|espanhol|portugu[êe]s|ingl[êe]s|tradu|revis|ortogra|erro de digita|hashtag|emoji|bandeira|caixa alta|mai[úu]scul|cidade|data|informa|conte[úu]do|tema|assunto|objetivo|perfil|roteiro|gancho|descri|b[ôo]nus|oferta|venda|inscri|nunca|n[ãa]o (vamos|podemos|quero) (falar|usar|colocar|dizer))/i;
/** quando o trecho também fala de visual, só entra se o pedido for claramente de texto */
const COPY_FORTE = /\b(texto|testo|copy|legenda|frase|chamada|cta|t[íi]tulo|mensagem|comunica|escrev|narrativ|descri|idioma|espanhol|portugu[êe]s|tradu|ortogra)/i;
const VISUAL = /\b(foto|imagem|imagens|cor\b|cores|verde|amarelo|preto|brilho|fonte|tipografia|logo|selo|layout|design|arte\b|l[âa]mina|enquadra|recort|m[úu]sica|trilha|edi[çc][ãa]o|cena|corte|transi|v[íi]deo|capa|filtro|contraste|tamanho|destaque visual|alinhamento|margem|assinatura)/i;

/** Do comentário do cliente, só os trechos sobre o texto (copy). Vazio quando o pedido é só visual. */
export function soCopy(content: string): string {
  const partes = content.split(/\n+|(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9✅⚠️📌🎁*•-])|\s(?=\d+[.)]\s)|\s[*•]\s/).map((x) => x.replace(/^[\s*•\-✅⚠️📌🎁0-9.)️⃣]+/u, '').trim()).filter(Boolean);
  const todoVisual = VISUAL.test(content);
  const fica = partes.filter((x) => {
    const c = COPY.test(x); const v = VISUAL.test(x);
    if (c) return !v || COPY_FORTE.test(x);
    // frase neutra: só entra quando o comentário inteiro não fala de visual
    return !v && !todoVisual && x.length > 12;
  });
  return fica.join(' · ').replace(/\s+/g, ' ').trim();
}
