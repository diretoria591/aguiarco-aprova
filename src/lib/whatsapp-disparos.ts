import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './alteracoes';
import { firstName, nowHM, todayYMD } from './format';
import { diaSemana } from './rotinas';
import { loadEquipeAbertas } from './demandas-server';
import { quemAgenda, toAgendadores } from './agenda-divisao';
import { enviarGuardado, enviarWhatsapp, whatsappClientes, whatsappLigado } from './whatsapp';
import { trabalhaNoDia, uteisAntes } from './radar-penalidade';
import { RADAR_DESDE } from './ranking';
import { AUTO, type Projeto } from './projetos';
import { ensureRotinas, loadPessoas } from './projetos-server';
import { chegouHora, horaDoCliente, localDe, noExpediente } from './expediente';

/*
 * Disparos do WhatsApp do Aprova (rodam junto da rotina de 10 em 10 minutos, /api/projetos/sync).
 * Política: poucas mensagens, só o que é importante. Cada disparo tem horário e uma chave única por dia,
 * então nunca sai repetido. Sem número cadastrado, a pessoa simplesmente não recebe.
 *  - 9h (dias úteis): atrasos graves para o João e a Kim · segunda: resumo da semana para os dois
 *  - 10h (dias úteis): lembrete de aprovação para o cliente (2 dias sem aprovar, no máximo 2 lembretes)
 *  - 9h–19h (dias úteis): conteúdo novo para aprovar (um aviso por lote, 45 min depois do último envio)
 *  - 15h (todo dia): post aprovado para hoje e ainda não agendado → quem agenda · radar aberto (a partir de jan/2027):
 *    "resolva até o fim do dia ou perde 5 pontos" (o desconto em si: radar-penalidade.ts)
 *  - 17h (dias úteis): alterações pedidas hoje, em lote, para a estrategista
 *  - 9h–20h (todo dia): e-mail de projeto (ex.: JAH) sem resposta há mais de 24h → Kim, uma vez por dia por conversa,
 *    até alguém responder ou ela tocar em "Estou ciente" (webhook)
 *  - 9h (dias de trabalho da pessoa): tarefas fixas dos projetos (ex.: as da Cintia no JAH) a partir do prazo, todo dia,
 *    até ela tocar em "Feito"; "Tô fazendo" passa para Em andamento e o lembrete continua (webhook)
 * Demanda urgente sai na hora (team-mail.ts → avisarUrgente).
 */

type Pessoa = { id: string; name: string; nickname: string | null; whatsapp: string | null; owner: boolean | null; email?: string | null; delivery_days?: number[] | null; delivery_hours?: string | null };
/** Supervisão (João): recebe os atrasos graves e o resumo da semana. */
const SUPERVISAO = () => (process.env.SUPERVISAO_EMAIL || 'supervisao@aguiareco.com.br').trim().toLowerCase();
const nome = (p: { name: string; nickname?: string | null }) => firstName(p.nickname || p.name);
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const inicioDoDia = (ymd: string) => new Date(`${ymd}T00:00:00-03:00`).toISOString();

function site() {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://aguiarco-aprova.vercel.app').replace(/\/$/, '');
}

async function equipe(admin: SupabaseClient) {
  const { data } = await admin.from('profiles').select('id, name, nickname, whatsapp, owner, email, delivery_days, delivery_hours');
  const ps = (data ?? []) as Pessoa[];
  return { ps, porId: new Map(ps.map((p) => [p.id, p])), // atrasos e resumo da semana: João (supervisão) e Kim
    acompanham: [ps.find((p) => (p.email ?? '').trim().toLowerCase() === SUPERVISAO()), ps.find((p) => p.owner)]
      .filter((p, i, a): p is Pessoa => !!p?.whatsapp && a.findIndex((x) => x?.id === p.id) === i) };
}

export async function dispararWhatsapp(admin: SupabaseClient) {
  if (!whatsappLigado()) return 'WhatsApp desligado';
  const hoje = todayYMD(), hm = nowHM(), dow = diaSemana(hoje), util = dow <= 5;
  const eq = await equipe(admin);
  const out: string[] = [];
  const run = async (nomeDisparo: string, f: () => Promise<string[]>) => {
    try { out.push(...(await f())); } catch (e) { out.push(`${nomeDisparo}: erro ${e instanceof Error ? e.message : String(e)}`); }
  };
  // cada aviso respeita o horário de trabalho e o fuso de quem recebe (expediente.ts); aqui só o recorte grosso
  await run('adiados', () => enviarAdiados(admin, eq));
  if (util && hm >= '06:00') await run('atrasos', () => atrasosGraves(admin, hoje, eq, dow === 1));
  // clientes: só depois da conversa com eles (WHATSAPP_CLIENTES=1)
  if (whatsappClientes() && hm >= '04:00' && hm < '19:00') await run('aprovar', () => conteudoParaAprovar(admin));
  if (whatsappClientes() && hm >= '04:00' && hm < '19:00') await run('lembrete', () => lembretesAprovacao(admin, hoje, eq));
  if (hm >= '08:00') await run('agendar', () => naoAgendados(admin, hoje, eq));
  if (hm >= '08:00' && hoje.slice(0, 7) >= RADAR_DESDE) await run('radar', () => radarParado(admin, hoje, eq));
  if (util && hm >= '08:00') await run('alteracoes', () => alteracoesDoDia(admin, hoje, eq));
  if (hm >= '06:00') await run('emails', () => emailsSemResposta(admin, hoje, eq));
  await run('tarefas', () => tarefasDeProjeto(admin, hoje, eq));
  return out;
}

type Eq = Awaited<ReturnType<typeof equipe>>;

/* ---------- João (supervisão) e Kim: atrasos graves (todo dia útil) e resumo da semana (segunda) ---------- */
async function atrasosGraves(admin: SupabaseClient, hoje: string, eq: Eq, segunda: boolean) {
  if (!eq.acompanham.length) return ['atrasos: João e Kim sem WhatsApp'];
  const agora = eq.acompanham.filter((d) => chegouHora(d, '09:00'));
  if (!agora.length) return [];
  const { rows } = await loadEquipeAbertas(admin, hoje);
  const abertas = rows.filter((r) => r.estado === 'aberta');
  const limite = uteisAntes(hoje, 2);
  const graves = abertas.filter((r) => r.due && r.due <= limite).sort((a, b) => a.due!.localeCompare(b.due!));
  const out: string[] = [];
  const porPessoa = (xs: typeof abertas) => {
    const c = new Map<string, number>();
    for (const r of xs) for (const id of r.paraIds?.length ? r.paraIds : ['?']) c.set(id, (c.get(id) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${eq.porId.get(id) ? nome(eq.porId.get(id)!) : 'sem pessoa'} ${n}`);
  };
  if (graves.length) {
    const g = graves[0];
    const txt = `${graves.length} (${porPessoa(graves).join(' · ')}). Mais antiga: ${g.title}${g.cliente && !g.title.includes(g.cliente) ? ` · ${g.cliente}` : ''}, prazo ${dm(g.due!)}`;
    for (const d of agora) out.push(await enviarWhatsapp(admin, {
      chave: `atrasos:${d.id}:${hoje}`, tipo: 'atrasos', modelo: 'atrasos', para: d.whatsapp, profileId: d.id,
      params: [nome(d), txt, `${site()}/dashboard/demandas`],
    }));
  }
  if (segunda) {
    const atrasadas = abertas.filter((r) => r.due && r.due < hoje).length;
    const tres = new Date(Date.now() - 3 * 86400e3).toISOString();
    const { data: pend } = await admin.from('posts').select('client_id, clients(name)').eq('status', 'pending').eq('is_roteiro', false).lte('sent_at', tres);
    const parados = [...new Set(((pend ?? []) as { clients: { name: string } | { name: string }[] | null }[]).map((p) => one(p.clients)?.name).filter(Boolean))];
    const { data: cts } = await admin.from('clients').select('name, contract_end').gte('contract_end', hoje).lte('contract_end', addDays(hoje, 30)).neq('situacao', 'pausado');
    const vencendo = ((cts ?? []) as { name: string; contract_end: string }[]).map((c) => `${c.name} (${dm(c.contract_end)})`);
    const partes = [
      `Atrasadas: ${atrasadas}`,
      `Abertas por pessoa: ${porPessoa(abertas).slice(0, 6).join(', ') || 'nenhuma'}`,
      `Clientes sem aprovar há 3 dias ou mais: ${parados.slice(0, 8).join(', ') || 'nenhum'}`,
      `Contratos vencendo em 30 dias: ${vencendo.join(', ') || 'nenhum'}`,
    ];
    for (const d of agora) out.push(await enviarWhatsapp(admin, {
      chave: `semana:${d.id}:${hoje}`, tipo: 'resumo_semana', modelo: 'resumo_semana', para: d.whatsapp, profileId: d.id,
      params: [nome(d), partes.join(' · '), `${site()}/dashboard`],
    }));
  }
  return out;
}

/* ---------- Cliente: conteúdo novo para aprovar (um aviso por lote) ---------- */
type Cli = { id: string; name: string; contact_name: string | null; whatsapp: string | null; access_token: string; situacao: string | null; strategist_id: string | null };
const CLI = 'id, name, contact_name, whatsapp, access_token, situacao, strategist_id';
const saudacao = (c: Cli) => firstName(c.contact_name) || c.name;
const linkAprovar = (c: Cli) => `${site()}/aprovar/${c.access_token}`;

/** Último aviso ao cliente (lote novo ou lembrete), sem contar os de teste. */
async function ultimoAviso(admin: SupabaseClient, clientId: string) {
  const { data } = await admin.from('whatsapp_envios').select('tipo, created_at').eq('client_id', clientId)
    .in('tipo', ['cliente_aprovar', 'cliente_lembrete']).in('status', ['enviado', 'enviando']).order('created_at', { ascending: false }).limit(10);
  return (data ?? []) as { tipo: string; created_at: string }[];
}

async function conteudoParaAprovar(admin: SupabaseClient) {
  const { data } = await admin.from('posts').select(`id, client_id, sent_at, clients!inner(${CLI})`)
    .eq('status', 'pending').eq('is_roteiro', false).gte('sent_at', new Date(Date.now() - 7 * 86400e3).toISOString());
  const porCliente = new Map<string, { c: Cli; sent: string[] }>();
  for (const p of (data ?? []) as unknown as { client_id: string; sent_at: string; clients: Cli | Cli[] }[]) {
    const c = one(p.clients);
    if (!c || c.situacao === 'pausado' || !c.whatsapp || !horaDoCliente(c.whatsapp)) continue;
    const x = porCliente.get(c.id) ?? { c, sent: [] };
    x.sent.push(p.sent_at);
    porCliente.set(c.id, x);
  }
  const out: string[] = [];
  const quieto = new Date(Date.now() - 45 * 60e3).toISOString();
  for (const { c, sent } of porCliente.values()) {
    const ult = (await ultimoAviso(admin, c.id))[0]?.created_at ?? '';
    const novos = sent.filter((s) => s > ult);
    // só depois que a equipe terminou de subir o lote (45 min sem envio novo)
    if (!novos.length || novos.some((s) => s > quieto)) continue;
    const ultimoEnvio = novos.sort().at(-1)!;
    out.push(await enviarWhatsapp(admin, {
      chave: `aprovar:${c.id}:${ultimoEnvio}`, tipo: 'cliente_aprovar', modelo: 'cliente_aprovar', para: c.whatsapp, clientId: c.id,
      params: [saudacao(c), plural(novos.length, 'conteúdo novo', 'conteúdos novos'), linkAprovar(c)],
    }));
  }
  return out;
}

/* ---------- Cliente: lembrete de aprovação (2 dias, no máximo 2) ---------- */
async function lembretesAprovacao(admin: SupabaseClient, hoje: string, eq: Eq) {
  const doisDias = new Date(Date.now() - 2 * 86400e3 + 30 * 60e3).toISOString();
  const { data } = await admin.from('posts').select(`id, client_id, sent_at, clients!inner(${CLI})`)
    .eq('status', 'pending').eq('is_roteiro', false).lte('sent_at', doisDias);
  const porCliente = new Map<string, { c: Cli; n: number }>();
  for (const p of (data ?? []) as unknown as { clients: Cli | Cli[] }[]) {
    const c = one(p.clients);
    if (!c || c.situacao === 'pausado' || !c.whatsapp || !horaDoCliente(c.whatsapp, '10:00')) continue;
    porCliente.set(c.id, { c, n: (porCliente.get(c.id)?.n ?? 0) + 1 });
  }
  const out: string[] = [];
  for (const { c, n } of porCliente.values()) {
    const avisos = await ultimoAviso(admin, c.id);
    if (!avisos.length) continue; // nunca recebeu o aviso pelo WhatsApp (conteúdo de antes): não cobra
    if (avisos[0].created_at > doisDias) continue; // falou com o cliente há menos de 2 dias
    const iLote = avisos.findIndex((a) => a.tipo === 'cliente_aprovar');
    const lembretes = iLote < 0 ? avisos.length : iLote;
    const qtd = n === 1 ? '1 conteúdo está' : `${n} conteúdos estão`;
    // no máximo 2 lembretes por lote; depois disso o cliente não é mais cobrado pelo WhatsApp
    if (lembretes < 2) {
      out.push(await enviarWhatsapp(admin, {
        chave: `lembrete:${c.id}:${hoje}`, tipo: 'cliente_lembrete', modelo: 'cliente_lembrete', para: c.whatsapp, clientId: c.id,
        params: [saudacao(c), qtd, linkAprovar(c)],
      }));
    }
  }
  return out;
}

/* ---------- Equipe: post aprovado para hoje e não agendado (15h) ---------- */
async function naoAgendados(admin: SupabaseClient, hoje: string, eq: Eq) {
  const { data } = await admin.from('posts').select('id, client_id, format, clients(name)')
    .eq('status', 'approved').eq('is_roteiro', false).eq('scheduled_date', hoje).is('scheduled_at', null);
  const posts = (data ?? []) as { client_id: string; format: string; clients: { name: string } | { name: string }[] | null }[];
  if (!posts.length) return [];
  const { data: team } = await admin.from('profiles').select('*').eq('does_scheduling', true);
  const ags = toAgendadores((team ?? []) as Parameters<typeof toAgendadores>[0]);
  const porPessoa = new Map<string, Map<string, number>>();
  for (const p of posts) {
    for (const id of quemAgenda(p, ags)) {
      const m = porPessoa.get(id) ?? new Map<string, number>();
      const n = one(p.clients)?.name ?? 'Cliente';
      m.set(n, (m.get(n) ?? 0) + 1);
      porPessoa.set(id, m);
    }
  }
  const out: string[] = [];
  for (const [id, m] of porPessoa) {
    const p = eq.porId.get(id);
    if (!p?.whatsapp) { out.push(`agendar: ${p?.name ?? id} sem WhatsApp`); continue; }
    if (!chegouHora(p, '15:00')) continue;
    out.push(await enviarWhatsapp(admin, {
      chave: `agendar:${id}:${hoje}`, tipo: 'nao_agendado', modelo: 'nao_agendado', para: p.whatsapp, profileId: id,
      params: [nome(p), [...m].map(([c, n]) => `${c} (${n})`).join(' · '), `${site()}/dashboard/agendamento`],
    }));
  }
  return out;
}

/* ---------- Estrategista: alterações pedidas hoje pelos clientes, em lote (17h) ---------- */
async function alteracoesDoDia(admin: SupabaseClient, hoje: string, eq: Eq) {
  const { data } = await admin.from('comments').select('post_id, posts!inner(client_id, clients!inner(id, name, strategist_id))')
    .eq('author_role', 'client').eq('kind', 'adjustment').gte('created_at', inicioDoDia(hoje));
  type C = { id: string; name: string; strategist_id: string | null };
  const porPessoa = new Map<string, Map<string, Set<string>>>();
  for (const r of (data ?? []) as unknown as { post_id: string; posts: { clients: C | C[] } | { clients: C | C[] }[] }[]) {
    const c = one(one(r.posts)?.clients);
    if (!c) continue;
    const quem = c.strategist_id;
    if (!quem) continue;
    const m = porPessoa.get(quem) ?? new Map<string, Set<string>>();
    const s = m.get(c.name) ?? new Set<string>();
    s.add(r.post_id);
    m.set(c.name, s);
    porPessoa.set(quem, m);
  }
  const out: string[] = [];
  for (const [id, m] of porPessoa) {
    const p = eq.porId.get(id);
    if (!p?.whatsapp) { out.push(`alteracoes: ${p?.name ?? id} sem WhatsApp`); continue; }
    if (!chegouHora(p, '17:00')) continue;
    const lista = [...m].sort((a, b) => b[1].size - a[1].size).map(([c, s]) => `${c} em ${plural(s.size, 'post', 'posts')}`).join(' · ');
    out.push(await enviarWhatsapp(admin, {
      chave: `alteracoes:${id}:${hoje}`, tipo: 'alteracoes_dia', modelo: 'alteracoes_dia', para: p.whatsapp, profileId: id,
      params: [nome(p), lista, `${site()}/dashboard/alteracoes`],
    }));
  }
  return out;
}

/* ---------- Radar (15h, a partir de jan/2027): aviso aberto hoje → "resolva até o fim do dia ou perde 5 pontos" ---------- */
async function radarParado(admin: SupabaseClient, hoje: string, eq: Eq) {
  const { data } = await admin.from('radar').select('id, profile_id, titulo, ciente_n').eq('status', 'aberto').lte('mostrar_em', hoje);
  const out: string[] = [];
  for (const r of (data ?? []) as { id: string; profile_id: string; titulo: string; ciente_n: number | null }[]) {
    const p = eq.porId.get(r.profile_id);
    if (!p) continue;
    // só nos dias em que a pessoa trabalha (são os dias em que o desconto vale)
    if (p.whatsapp && trabalhaNoDia(p.delivery_days, hoje) && chegouHora(p, '15:00')) {
      out.push(await enviarWhatsapp(admin, {
        chave: `radar:${r.id}:${hoje}`, tipo: 'radar_parado', modelo: 'radar_parado', para: p.whatsapp, profileId: p.id,
        params: [nome(p), r.titulo, `${site()}/dashboard`],
      }));
    }
  }
  return out;
}

/* ---------- Kim: e-mail de projeto sem resposta há mais de 24h (com botão "Estou ciente") ---------- */
async function emailsSemResposta(admin: SupabaseClient, hoje: string, eq: Eq) {
  const dona = eq.ps.find((p) => p.owner);
  if (!dona?.whatsapp) return ['emails: Kim sem WhatsApp'];
  if (!noExpediente(dona)) return [];
  const desde = new Date(Date.now() - 14 * 86400e3).toISOString();
  const { data } = await admin.from('projeto_emails').select('id, projeto_id, thread_id, from_name, from_email, subject, sent_at, direction, dismissed_at, projetos(name, slug)')
    .gte('sent_at', desde).order('sent_at', { ascending: false });
  type E = { id: string; projeto_id: string; thread_id: string; from_name: string; from_email: string; subject: string; sent_at: string; direction: 'in' | 'out'; dismissed_at: string | null; projetos: { name: string; slug: string } | { name: string; slug: string }[] | null };
  const ultimo = new Map<string, E>();
  for (const e of (data ?? []) as E[]) if (!ultimo.has(`${e.projeto_id}:${e.thread_id}`)) ultimo.set(`${e.projeto_id}:${e.thread_id}`, e);
  const out: string[] = [];
  const limite = Date.now() - 24 * 3600e3;
  for (const e of ultimo.values()) {
    // a última mensagem da conversa veio do cliente/parceiro, ninguém respondeu e ninguém dispensou
    if (e.direction !== 'in' || e.dismissed_at || Date.parse(e.sent_at) > limite || AUTO.test(`${e.from_email} ${e.from_name}`)) continue;
    const pj = one(e.projetos);
    const horas = Math.round((Date.now() - Date.parse(e.sent_at)) / 3600e3);
    const quanto = horas < 48 ? `${horas} horas` : `${Math.floor(horas / 24)} dias`;
    const de = e.from_name?.trim() ? `${e.from_name.trim()} (${e.from_email.split('@')[1] ?? e.from_email})` : e.from_email;
    out.push(await enviarWhatsapp(admin, {
      chave: `email:${e.projeto_id}:${e.thread_id}:${hoje}`, tipo: 'email_sem_resposta', modelo: 'email_sem_resposta', para: dona.whatsapp, profileId: dona.id,
      params: [nome(dona), de, pj?.name ?? 'projeto', quanto, e.subject?.trim() || '(sem assunto)', `${site()}/dashboard/projetos/${pj?.slug ?? ''}`],
      payloads: [`ciente:${e.projeto_id}:${e.thread_id}`],
    }));
  }
  return out;
}

/* ---------- Tarefas dos projetos (rotinas do mês/semana): lembrete diário até marcar "Feito" ---------- */
/** No máximo tantos lembretes por pessoa por dia (os de prazo mais antigo primeiro), para não virar spam. */
const MAX_TAREFAS_DIA = 3;
async function tarefasDeProjeto(admin: SupabaseClient, hoje: string, eq: Eq) {
  // as tarefas fixas nascem quando alguém abre o projeto; aqui garante que existam mesmo sem ninguém abrir
  const [{ data: pjs }, pessoas] = await Promise.all([admin.from('projetos').select('*'), loadPessoas(admin)]);
  for (const pj of (pjs ?? []) as Projeto[]) await ensureRotinas(admin, pj, pessoas).catch(() => undefined);
  const desde = addDays(hoje, -21);
  const { data } = await admin.from('projeto_tarefas').select('id, title, due_date, status, owner_id, projetos(name, slug)')
    .eq('kind', 'rotina').in('status', ['a_fazer', 'andamento', 'travado']).not('owner_id', 'is', null)
    .gte('due_date', desde).lte('due_date', addDays(hoje, 1)).order('due_date');
  type T = { id: string; title: string; due_date: string; status: string; owner_id: string; projetos: { name: string; slug: string } | { name: string; slug: string }[] | null };
  const porPessoa = new Map<string, T[]>();
  for (const t of (data ?? []) as T[]) porPessoa.set(t.owner_id, [...(porPessoa.get(t.owner_id) ?? []), t]);
  const out: string[] = [];
  for (const [id, ts] of porPessoa) {
    const p = eq.porId.get(id);
    if (!p?.whatsapp) { out.push(`tarefas: ${p?.name ?? id} sem WhatsApp`); continue; }
    // no começo do expediente dela, no fuso dela (ex.: Cintia, 9h em Portugal)
    if (!chegouHora(p, '00:00')) continue;
    const dia = localDe(p).ymd;
    for (const t of ts.filter((x) => x.due_date <= dia).slice(0, MAX_TAREFAS_DIA)) {
      const pj = one(t.projetos);
      const prazo = t.due_date === dia ? 'hoje' : `${dm(t.due_date)} (atrasada)`;
      out.push(await enviarWhatsapp(admin, {
        chave: `tarefa:${t.id}:${dia}`, tipo: 'tarefa_projeto', modelo: 'tarefa_projeto', para: p.whatsapp, profileId: id,
        params: [nome(p), pj?.name ?? 'projeto', t.title, prazo, `${site()}/dashboard/projetos/${pj?.slug ?? ''}`],
        payloads: [`tarefa:fazendo:${t.id}`, `tarefa:feito:${t.id}`],
      }));
    }
  }
  return out;
}

/* ---------- Demanda urgente: na hora (chamado pelo team-mail) ---------- */
export async function avisarUrgente(admin: SupabaseClient, profileId: string, o: { titulo: string; due?: string | null; path: string; key: string }) {
  if (!whatsappLigado()) return;
  const { data } = await admin.from('profiles').select('id, name, nickname, whatsapp, delivery_days, delivery_hours').eq('id', profileId).maybeSingle();
  const p = data as Pessoa | null;
  if (!p?.whatsapp) return;
  const hoje = todayYMD();
  const prazo = !o.due ? 'o quanto antes' : o.due <= hoje ? 'hoje' : o.due === addDays(hoje, 1) ? 'amanhã' : dm(o.due);
  // fora do expediente dela: fica guardada e sai quando ela começar a trabalhar (enviarAdiados)
  await enviarWhatsapp(admin, {
    chave: `urgente:${profileId}:${o.key}`, tipo: 'demanda_urgente', modelo: 'demanda_urgente', para: p.whatsapp, profileId,
    params: [nome(p), o.titulo, prazo, `${site()}${o.path}`], adiar: !noExpediente(p),
  });
}

/* ---------- Avisos guardados fora do expediente: saem quando a pessoa começa a trabalhar (até 2 dias depois) ---------- */
async function enviarAdiados(admin: SupabaseClient, eq: Eq) {
  const { data } = await admin.from('whatsapp_envios').select('id, profile_id, created_at').eq('status', 'adiado').limit(50);
  const out: string[] = [];
  for (const r of (data ?? []) as { id: string; profile_id: string | null; created_at: string }[]) {
    if (Date.now() - Date.parse(r.created_at) > 48 * 3600e3) {
      await admin.from('whatsapp_envios').update({ status: 'expirado' }).eq('id', r.id);
      continue;
    }
    const p = r.profile_id ? eq.porId.get(r.profile_id) : null;
    if (p && !noExpediente(p)) continue;
    out.push(await enviarGuardado(admin, r.id));
  }
  return out;
}
