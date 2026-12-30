import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, worksOn } from './alteracoes';
import { firstName, nowHM, todayYMD } from './format';
import { diaSemana } from './rotinas';
import { quemAgenda, toAgendadores } from './agenda-divisao';
import { CLIENTES_DESDE, IMEDIATOS, INTERVALO_EQUIPE_MS, SO_NO_DIA, enviarGuardado, enviarWhatsapp, numeroWa, ultimaParaPessoa, whatsappClientes, whatsappLigado } from './whatsapp';
import { trabalhaNoDia } from './radar-penalidade';
import { RADAR_DESDE } from './ranking';
import { AUTO, type Projeto } from './projetos';
import { ensureRotinas, loadPessoas } from './projetos-server';
import { agoraEm, chegouHora, fusoDoNumero, horaDoCliente, localDe, noExpediente } from './expediente';
import { loadParaRevisar } from './novidades-server';
import { REVELACOES } from './premios';
import { loadEquipeAbertas } from './demandas-server';
import { chaveNome } from './reunioes';

/*
 * Disparos do WhatsApp do Aprova (rodam junto da rotina de 10 em 10 minutos, /api/projetos/sync).
 * Política: poucas mensagens, só o que é importante. Cada disparo tem horário e uma chave única por dia,
 * então nunca sai repetido. Sem número cadastrado, a pessoa simplesmente não recebe.
 *  - (sem atrasos nem resumo da semana pelo WhatsApp: a Kim prefere que o João confira no Aprova)
 *  - 10h (dias úteis): lembrete de aprovação para o cliente (2 dias sem aprovar, no máximo 2 lembretes)
 *  - 10h, 13h e 16h no fuso do cliente (dias úteis): conteúdo novo para aprovar, tudo de uma vez e um aviso só por número
 *  - 12/01/2027, 10h no fuso do cliente: boas-vindas do Gui (uma vez por número); depois os avisos ligam para todos
 *  - 15h (todo dia): post aprovado para hoje e ainda não agendado → quem agenda · radar aberto (a partir de jan/2027):
 *    "resolva até o fim do dia ou perde 5 pontos" (o desconto em si: radar-penalidade.ts)
 *  - (alterações pedidas hoje para a estrategista: desligado a pedido da Kim)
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
  const hoje = todayYMD(), hm = nowHM(), util = diaSemana(hoje) <= 5;
  const eq = await equipe(admin);
  const out: string[] = [];
  const run = async (nomeDisparo: string, f: () => Promise<string[]>) => {
    try { out.push(...(await f())); } catch (e) { out.push(`${nomeDisparo}: erro ${e instanceof Error ? e.message : String(e)}`); }
  };
  // cada aviso respeita o horário de trabalho e o fuso de quem recebe (expediente.ts); aqui só o recorte grosso
  await run('adiados', () => enviarAdiados(admin, eq));
  // clientes: todos a partir de 12/01/2027 (primeiro a boas-vindas do Gui, às 10h; os avisos de conteúdo começam
  // no horário fixo seguinte); antes disso, só os liberados um a um (clients.whatsapp_liberado)
  if (hm >= '04:00' && hm < '19:00') await run('boas-vindas', () => boasVindasClientes(admin));
  if (hm >= '04:00' && hm < '19:00') await run('aprovar', () => conteudoParaAprovar(admin));
  if (whatsappClientes() && hm >= '04:00' && hm < '19:00') await run('lembrete', () => lembretesAprovacao(admin, hoje));
  await run('contrato', () => lembretesContrato(admin, hoje));
  if (hm >= '08:00') await run('agendar', () => naoAgendados(admin, hoje, eq));
  if (hm >= '08:00' && hoje.slice(0, 7) >= RADAR_DESDE) await run('radar', () => radarParado(admin, hoje, eq));
  // alterações do dia para a estrategista: desligado (pedido da Kim: quem decide quem faz é a Kim/João, não a estrategista)
  if (hm >= '06:00') await run('emails', () => emailsSemResposta(admin, hoje, eq));
  await run('tarefas', () => tarefasDeProjeto(admin, hoje, eq));
  await run('revisar', () => revisarEntregas(admin, eq));
  await run('entregas', () => resumoEntregasKim(admin, eq));
  await run('segunda', () => clienteComFuso(admin, hoje, eq));
  await run('ponto', () => lembretePonto(admin, eq));
  await run('fixos', () => lembretesFixos(admin, eq));
  await run('prioridade', () => prioridadeCliente(admin, hoje, eq));
  await run('revelacao', () => avisoRevelacao(admin, hoje, eq));
  await run('espera', () => cobrarEsperas(admin, hoje, eq));
  await run('reuniao', () => reunioesEquipe(admin, hoje, hm, eq));
  return out;
}

type Eq = Awaited<ReturnType<typeof equipe>>;

/* ---------- Revelação no Aprova (ex.: dicas do ranking): aviso curto no WhatsApp de quem disputa o ranking ---------- */
async function avisoRevelacao(admin: SupabaseClient, hoje: string, eq: Eq) {
  const out: string[] = [];
  const kim = eq.ps.find((p) => p.owner);
  for (const r of REVELACOES) {
    if (!r.whatsapp || r.whatsapp.dia !== hoje) continue;
    const { data } = await admin.from('profiles').select('id').eq('ranking', true);
    for (const { id } of (data ?? []) as { id: string }[]) {
      const p = eq.porId.get(id);
      if (!p?.whatsapp) { out.push(`revelacao: ${p?.name ?? id} sem WhatsApp`); continue; }
      // na hora em que o expediente dela começa (mesmo que hoje não seja dia de trabalho dela)
      const l = localDe(p);
      if (l.hm < l.ini || l.hm >= '20:00') continue;
      out.push(await enviarWhatsapp(admin, {
        chave: `revelacao:${r.id}:${id}`, tipo: 'revelacao', modelo: 'resposta', para: p.whatsapp, profileId: id,
        params: [nome(p), kim ? nome(kim) : 'Kim', r.whatsapp.texto],
      }));
    }
  }
  return out;
}

/* ---------- Cliente: conteúdo novo para aprovar (horário fixo, um aviso por número) ---------- */
type Cli = { id: string; name: string; contact_name: string | null; whatsapp: string | null; access_token: string; situacao: string | null; strategist_id: string | null; whatsapp_liberado?: boolean | null };
const CLI = 'id, name, contact_name, whatsapp, access_token, situacao, strategist_id, whatsapp_liberado';
const saudacao = (c: Cli) => firstName(c.contact_name) || c.name;
const linkAprovar = (c: Cli) => `${site()}/aprovar/${c.access_token}`;

/*
 * Pedido da Kim: o cliente não recebe aviso a cada conteúdo que sobe. O Aprova só olha em horários fixos
 * (10h, 13h e 16h no fuso do cliente; Europa no horário de lá) e manda tudo o que ficou pronto de uma vez.
 * Quem aprova várias contas no mesmo número (ex.: a Vivi) recebe UM aviso, com um parágrafo e um link por conta.
 */
export const HORARIOS_CLIENTE = ['10:00', '13:00', '16:00'];
/** Horário fixo em que estamos agora no fuso do cliente ("2027-01-12 13:00"), ou null fora dos dias úteis e depois das 19h. */
function horarioFixo(w: string) {
  const l = agoraEm(fusoDoNumero(w));
  if (l.dow > 5 || l.hm >= '19:00') return null;
  const h = HORARIOS_CLIENTE.filter((x) => l.hm >= x).at(-1);
  return h ? `${l.ymd} ${h}` : null;
}

/** Últimos avisos de conteúdo (lote novo ou lembrete) para este número, sem contar os de teste. */
async function ultimosAvisos(admin: SupabaseClient, numero: string) {
  const { data } = await admin.from('whatsapp_envios').select('tipo, created_at').eq('para', numero)
    .in('tipo', ['cliente_aprovar', 'cliente_lembrete']).in('status', ['enviado', 'enviando']).order('created_at', { ascending: false }).limit(10);
  return (data ?? []) as { tipo: string; created_at: string }[];
}

/** Cliente que já pode receber WhatsApp: todos a partir de 12/01/2027 (ou WHATSAPP_CLIENTES=1), ou só os liberados um a um pela Kim. */
const clienteLiberado = (c: Cli) => whatsappClientes() || !!c.whatsapp_liberado;

type Conta = { c: Cli; n: number };
/** Posts de cada número, separados por conta (só clientes ativos, com número e liberados). */
function porNumero<T extends { clients: Cli | Cli[] }>(posts: T[], contar: (p: T) => boolean = () => true) {
  const m = new Map<string, Map<string, Conta>>();
  for (const p of posts) {
    const c = one(p.clients);
    const num = numeroWa(c?.whatsapp);
    if (!c || !num || c.situacao === 'pausado' || !clienteLiberado(c) || !contar(p)) continue;
    const contas = m.get(num) ?? new Map<string, Conta>();
    contas.set(c.id, { c, n: (contas.get(c.id)?.n ?? 0) + 1 });
    m.set(num, contas);
  }
  return m;
}
/** Saudação do número: o primeiro contato com nome cadastrado. */
const saudacaoDe = (contas: Conta[]) => saudacao(contas.find((x) => firstName(x.c.contact_name))?.c ?? contas[0].c);
/** Um parágrafo por conta: "Neu Professional (3 conteúdos): link". Mais de 4 contas: as extras vão juntas no último. */
function paragrafos(contas: Conta[]) {
  const l = contas.map(({ c, n }) => `${c.name} (${plural(n, 'conteúdo', 'conteúdos')}): ${linkAprovar(c)}`);
  return l.length <= 4 ? l : [...l.slice(0, 3), l.slice(3).join(' · ')];
}
const modeloContas = (tipo: 'aprovar' | 'lembrete', k: number) => `cliente_${tipo}_contas${Math.min(Math.max(k, 2), 4) as 2 | 3 | 4}` as const;

/** Boas-vindas do Gui já enviadas, por número (o aviso de conteúdo só começa 2 horas depois dela). */
async function boasVindasEnviadas(admin: SupabaseClient) {
  const { data } = await admin.from('whatsapp_envios').select('para, created_at').eq('tipo', 'cliente_boas_vindas').eq('status', 'enviado');
  return new Map(((data ?? []) as { para: string; created_at: string }[]).map((x) => [x.para, x.created_at]));
}

async function conteudoParaAprovar(admin: SupabaseClient) {
  const { data } = await admin.from('posts').select(`id, client_id, sent_at, clients!inner(${CLI})`)
    .eq('status', 'pending').eq('is_roteiro', false).gte('sent_at', new Date(Date.now() - 7 * 86400e3).toISOString());
  const posts = (data ?? []) as unknown as { sent_at: string; clients: Cli | Cli[] }[];
  const bv = await boasVindasEnviadas(admin);
  const duasHoras = new Date(Date.now() - 2 * 3600e3).toISOString();
  const out: string[] = [];
  const nums = new Set(posts.map((p) => numeroWa(one(p.clients)?.whatsapp)).filter((x): x is string => !!x));
  for (const num of nums) {
    const horario = horarioFixo(num);
    if (!horario) continue;
    const ult = (await ultimosAvisos(admin, num))[0]?.created_at ?? '';
    // cliente que ainda não estava liberado: só depois da boas-vindas do Gui (e 2 horas depois dela)
    const pronto = (c: Cli) => !!c.whatsapp_liberado || ((bv.get(num) ?? '9') <= duasHoras);
    const contas = [...(porNumero(posts.filter((p) => numeroWa(one(p.clients)?.whatsapp) === num), (p) => p.sent_at > ult && pronto(one(p.clients)!)).get(num)?.values() ?? [])];
    if (!contas.length) continue;
    const total = contas.reduce((s, x) => s + x.n, 0);
    const base = { chave: `aprovar:${num}:${horario}`, tipo: 'cliente_aprovar', para: num, clientId: contas[0].c.id };
    out.push(await enviarWhatsapp(admin, contas.length === 1
      ? { ...base, modelo: 'cliente_aprovar_v4', params: [saudacaoDe(contas), plural(total, 'conteúdo novo', 'conteúdos novos'), linkAprovar(contas[0].c)] }
      : { ...base, modelo: modeloContas('aprovar', contas.length), params: [saudacaoDe(contas), plural(total, 'conteúdo novo', 'conteúdos novos'), ...paragrafos(contas)] }));
  }
  return out;
}

/* ---------- Cliente: lembrete de aprovação (2 dias, no máximo 2; um por número) ---------- */
async function lembretesAprovacao(admin: SupabaseClient, hoje: string) {
  const doisDias = new Date(Date.now() - 2 * 86400e3 + 30 * 60e3).toISOString();
  const { data } = await admin.from('posts').select(`id, client_id, sent_at, clients!inner(${CLI})`)
    .eq('status', 'pending').eq('is_roteiro', false).lte('sent_at', doisDias);
  const grupos = porNumero((data ?? []) as unknown as { clients: Cli | Cli[] }[]);
  const out: string[] = [];
  for (const [num, m] of grupos) {
    if (!horaDoCliente(num, '10:00')) continue;
    const avisos = await ultimosAvisos(admin, num);
    if (!avisos.length) continue; // nunca recebeu o aviso pelo WhatsApp (conteúdo de antes): não cobra
    if (avisos[0].created_at > doisDias) continue; // falou com o cliente há menos de 2 dias
    const iLote = avisos.findIndex((a) => a.tipo === 'cliente_aprovar');
    const lembretes = iLote < 0 ? avisos.length : iLote;
    // no máximo 2 lembretes por lote; depois disso o cliente não é mais cobrado pelo WhatsApp
    if (lembretes >= 2) continue;
    const contas = [...m.values()];
    const total = contas.reduce((s, x) => s + x.n, 0);
    const qtd = total === 1 ? '1 conteúdo está' : `${total} conteúdos estão`;
    const base = { chave: `lembrete:${num}:${hoje}`, tipo: 'cliente_lembrete', para: num, clientId: contas[0].c.id };
    out.push(await enviarWhatsapp(admin, contas.length === 1
      ? { ...base, modelo: 'cliente_lembrete_v3', params: [saudacaoDe(contas), qtd, linkAprovar(contas[0].c)] }
      : { ...base, modelo: modeloContas('lembrete', contas.length), params: [saudacaoDe(contas), qtd, ...paragrafos(contas)] }));
  }
  return out;
}

/* ---------- Cliente: boas-vindas do Gui (12/01/2027, 10h no fuso do cliente, uma vez por número) ---------- */
async function boasVindasClientes(admin: SupabaseClient) {
  if (todayYMD() < CLIENTES_DESDE) return [];
  const { data } = await admin.from('clients').select(CLI).not('whatsapp', 'is', null);
  const porNum = new Map<string, Cli[]>();
  for (const c of (data ?? []) as Cli[]) {
    const num = numeroWa(c.whatsapp);
    if (!num || c.situacao === 'pausado') continue;
    porNum.set(num, [...(porNum.get(num) ?? []), c]);
  }
  const out: string[] = [];
  for (const [num, cs] of porNum) {
    if (agoraEm(fusoDoNumero(num)).ymd < CLIENTES_DESDE || !horaDoCliente(num, '10:00')) continue;
    out.push(await enviarWhatsapp(admin, {
      chave: `boas-vindas:${num}`, tipo: 'cliente_boas_vindas', modelo: 'cliente_boas_vindas', para: num, clientId: cs[0].id,
      params: [saudacaoDe(cs.map((c) => ({ c, n: 0 }))), 'sua conta com a Aguiar&Co'],
    }));
  }
  return out;
}

/* ---------- Cliente: contrato esperando assinatura (a cada 2 dias, no máximo 2 lembretes) ---------- */
async function lembretesContrato(admin: SupabaseClient, hoje: string) {
  const doisDias = new Date(Date.now() - 2 * 86400e3 + 30 * 60e3).toISOString();
  const { data } = await admin.from('clients').select('id, name, contact_name, whatsapp, contract_sign_url, contract_sent_at, situacao')
    .not('contract_sent_at', 'is', null).is('contract_signed_at', null).lte('contract_sent_at', doisDias);
  const out: string[] = [];
  for (const c of (data ?? []) as { id: string; name: string; contact_name: string | null; whatsapp: string | null; contract_sign_url: string | null; contract_sent_at: string; situacao: string | null }[]) {
    if (c.situacao === 'pausado' || !c.whatsapp || !c.contract_sign_url || !horaDoCliente(c.whatsapp, '10:00')) continue;
    const { data: env } = await admin.from('whatsapp_envios').select('created_at').eq('client_id', c.id)
      .in('tipo', ['contrato_assinar', 'contrato_lembrete']).in('status', ['enviado', 'enviando']).gte('created_at', c.contract_sent_at).order('created_at', { ascending: false });
    const lista = (env ?? []) as { created_at: string }[];
    if (lista.length >= 3 || (lista[0] && lista[0].created_at > doisDias)) continue;
    out.push(await enviarWhatsapp(admin, {
      chave: `contrato-lembrete:${c.id}:${hoje}`, tipo: 'contrato_lembrete', modelo: 'contrato_lembrete_v2', para: c.whatsapp, clientId: c.id,
      params: [firstName(c.contact_name) || c.name, c.name, c.contract_sign_url],
    }));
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
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function alteracoesDoDia(admin: SupabaseClient, hoje: string, eq: Eq) {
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

/* ---------- E-mail de projeto sem resposta há mais de 24h (com botão "Estou ciente") ----------
 * Vai para quem da equipe abriu a conversa (ex.: a Cintia escreveu para o Rafa → a resposta dele é dela).
 * Se ninguém da equipe abriu, vai para quem da equipe estava no "Para" do e-mail; senão, para a Kim.
 */
async function emailsSemResposta(admin: SupabaseClient, hoje: string, eq: Eq) {
  const dona = eq.ps.find((p) => p.owner);
  const porEmail = new Map(eq.ps.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]));
  const desde = new Date(Date.now() - 30 * 86400e3).toISOString();
  const { data } = await admin.from('projeto_emails').select('id, projeto_id, thread_id, from_name, from_email, to_list, subject, sent_at, direction, dismissed_at, projetos(name, slug)')
    .gte('sent_at', desde).order('sent_at', { ascending: true });
  type E = { id: string; projeto_id: string; thread_id: string; from_name: string; from_email: string; to_list: string | null; subject: string; sent_at: string; direction: 'in' | 'out'; dismissed_at: string | null; projetos: { name: string; slug: string } | { name: string; slug: string }[] | null };
  const conversas = new Map<string, E[]>();
  for (const e of (data ?? []) as E[]) { const k = `${e.projeto_id}:${e.thread_id}`; conversas.set(k, [...(conversas.get(k) ?? []), e]); }
  const out: string[] = [];
  const limite = Date.now() - 24 * 3600e3;
  const recente = Date.now() - 14 * 86400e3;
  for (const msgs of conversas.values()) {
    const e = msgs[msgs.length - 1];
    // a última mensagem da conversa veio do cliente/parceiro, ninguém respondeu e ninguém dispensou
    if (e.direction !== 'in' || e.dismissed_at || Date.parse(e.sent_at) > limite || Date.parse(e.sent_at) < recente || AUTO.test(`${e.from_email} ${e.from_name}`)) continue;
    const abriu = msgs.find((m) => m.direction === 'out' && porEmail.has(m.from_email.toLowerCase()));
    const noPara = (e.to_list ?? '').toLowerCase().match(/[\w.+-]+@[\w.-]+/g)?.map((x) => porEmail.get(x)).find(Boolean);
    const resp = (abriu && porEmail.get(abriu.from_email.toLowerCase())) || noPara || dona;
    if (!resp?.whatsapp) { out.push(`emails: ${resp?.name ?? 'Kim'} sem WhatsApp`); continue; }
    if (!noExpediente(resp)) continue;
    const pj = one(e.projetos);
    const horas = Math.round((Date.now() - Date.parse(e.sent_at)) / 3600e3);
    const quanto = horas < 48 ? `${horas} horas` : `${Math.floor(horas / 24)} dias`;
    const de = e.from_name?.trim() ? `${e.from_name.trim()} (${e.from_email.split('@')[1] ?? e.from_email})` : e.from_email;
    out.push(await enviarWhatsapp(admin, {
      chave: `email:${e.projeto_id}:${e.thread_id}:${hoje}`, tipo: 'email_sem_resposta', modelo: 'email_sem_resposta', para: resp.whatsapp, profileId: resp.id,
      params: [nome(resp), de, pj?.name ?? 'projeto', quanto, e.subject?.trim() || '(sem assunto)', `${site()}/dashboard/projetos/${pj?.slug ?? ''}`],
      payloads: [`ciente:${e.projeto_id}:${e.thread_id}`],
    }));
  }
  return out;
}

/* ---------- Tarefas dos projetos (rotinas do mês/semana): lembrete diário até marcar "Feito" ---------- */
/** No máximo tantos lembretes por pessoa por dia (os de prazo mais antigo primeiro), para não virar spam. */
const MAX_TAREFAS_DIA = 3;
async function tarefasDeProjeto(admin: SupabaseClient, hoje: string, eq: Eq) {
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
/** true: a pessoa recebe pelo WhatsApp (enviado ou guardado para o expediente), então o e-mail não precisa sair. */
export async function avisarUrgente(admin: SupabaseClient, profileId: string, o: { titulo: string; due?: string | null; path: string; key: string }): Promise<boolean> {
  if (!whatsappLigado()) return false;
  const { data } = await admin.from('profiles').select('id, name, nickname, whatsapp, delivery_days, delivery_hours').eq('id', profileId).maybeSingle();
  const p = data as Pessoa | null;
  if (!p?.whatsapp) return false;
  const hoje = todayYMD();
  const prazo = !o.due ? 'o quanto antes' : o.due <= hoje ? 'hoje' : o.due === addDays(hoje, 1) ? 'amanhã' : dm(o.due);
  // fora do expediente dela: fica guardada e sai quando ela começar a trabalhar (enviarAdiados)
  const r = await enviarWhatsapp(admin, {
    chave: `urgente:${profileId}:${o.key}`, tipo: 'demanda_urgente', modelo: 'demanda_urgente', para: p.whatsapp, profileId,
    params: [nome(p), o.titulo, prazo, `${site()}${o.path}`], adiar: !noExpediente(p),
  });
  // no modo de teste a mensagem vai para o número de teste: o e-mail continua saindo
  return /: (enviado|guardado para o expediente|já enviado)$/.test(r);
}

/* ---------- Fila: avisos guardados (fora do expediente ou porque a pessoa recebeu algo há menos de 2 horas) ----------
 * Saem no expediente de cada pessoa, uma por vez, com 2 horas entre uma e outra (urgente e ajuste não esperam).
 * Os mais antigos primeiro. Expiram depois de 48h (ou 10h, para os avisos que só valem no dia). */
async function enviarAdiados(admin: SupabaseClient, eq: Eq) {
  const { data } = await admin.from('whatsapp_envios').select('id, profile_id, tipo, created_at').eq('status', 'adiado')
    .order('created_at').limit(200);
  const out: string[] = [];
  const ocupada = new Set<string>(); // já mandou uma nesta rodada
  for (const r of (data ?? []) as { id: string; profile_id: string | null; tipo: string; created_at: string }[]) {
    const idade = Date.now() - Date.parse(r.created_at);
    if (idade > 48 * 3600e3 || (SO_NO_DIA.has(r.tipo) && idade > 10 * 3600e3)) {
      await admin.from('whatsapp_envios').update({ status: 'expirado' }).eq('id', r.id);
      continue;
    }
    const p = r.profile_id ? eq.porId.get(r.profile_id) : null;
    if (p && !noExpediente(p)) continue;
    if (r.profile_id && !IMEDIATOS.has(r.tipo)) {
      if (ocupada.has(r.profile_id)) continue;
      const ult = await ultimaParaPessoa(admin, r.profile_id);
      if (ult !== null && Date.now() - ult < INTERVALO_EQUIPE_MS) continue;
      ocupada.add(r.profile_id);
    }
    out.push(await enviarGuardado(admin, r.id));
  }
  return out;
}

/** Tarefas fixas dos projetos (rotinas): nascem a cada rodada, mesmo com o WhatsApp desligado e sem ninguém abrir o projeto. */
export async function garantirRotinas(admin: SupabaseClient) {
  const [{ data: pjs }, pessoas] = await Promise.all([admin.from('projetos').select('*').eq('active', true), loadPessoas(admin)]);
  for (const pj of (pjs ?? []) as Projeto[]) await ensureRotinas(admin, pj, pessoas).catch(() => undefined);
  return (pjs ?? []).length;
}

/* ---------- João: entregas dos clientes que ele revisa (8h e 17h, nos dias de trabalho dele) ---------- */
/** Clientes em que toda entrega passa pela revisão do João (pedido da Kim). */
const REVISAO_JOAO = ['Espaço Hi Beleza', 'Espaço Hi Saúde', 'Ellen Amadi', 'Oper Lead'];
async function revisarEntregas(admin: SupabaseClient, eq: Eq) {
  const joao = eq.ps.find((p) => (p.email ?? '').trim().toLowerCase() === SUPERVISAO());
  if (!joao?.whatsapp) return ['revisar: João sem WhatsApp'];
  const l = localDe(joao);
  if (!(joao.delivery_days?.length ? joao.delivery_days : [1, 2, 3, 4, 5]).includes(l.dow)) return [];
  const turno = l.hm >= '08:00' && l.hm < '12:00' ? 'manha' : l.hm >= '17:00' && l.hm < '20:00' ? 'tarde' : null;
  if (!turno) return [];
  const alvo = new Set(REVISAO_JOAO.map(chaveNome));
  const itens = (await loadParaRevisar(admin)).filter((n) => n.cliente && alvo.has(chaveNome(n.cliente)));
  if (!itens.length) return [];
  const porCliente = new Map<string, number>();
  for (const n of itens) porCliente.set(n.cliente!, (porCliente.get(n.cliente!) ?? 0) + 1);
  const resumo = `${plural(itens.length, 'entrega', 'entregas')} (${[...porCliente].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(' · ')})`;
  const velha = [...itens].sort((a, b) => a.quando.localeCompare(b.quando))[0];
  const dias = Math.floor((Date.now() - Date.parse(velha.quando)) / 86400e3);
  const ha = dias <= 0 ? 'hoje' : dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
  return [await enviarWhatsapp(admin, {
    chave: `revisar:${joao.id}:${l.ymd}:${turno}`, tipo: 'revisar_entregas', modelo: 'revisar_entregas', para: joao.whatsapp, profileId: joao.id,
    params: [nome(joao), turno === 'manha' ? 'início do expediente' : 'fim do expediente', resumo, `${velha.texto.replace(/ · .*$/, '')}, ${ha}`, `${site()}/dashboard/demandas?aba=conferir`],
  })];
}

/* ---------- Segunda 8h: demanda atrasada de cliente com fuso à frente (pedido da Kim: Brenda e a Suzane, na Espanha) ---------- */
const SEGUNDA_CEDO = [
  // a Brenda saiu daqui: agora recebe todo dia, no início do expediente, o aviso dos clientes da Europa (prioridadeCliente)
] as { pessoa: string; cliente: string; motivo: string }[];
async function clienteComFuso(admin: SupabaseClient, hoje: string, eq: Eq) {
  const out: string[] = [];
  let rows: Awaited<ReturnType<typeof loadEquipeAbertas>>['rows'] | null = null;
  for (const r of SEGUNDA_CEDO) {
    const p = eq.ps.find((x) => chaveNome(x.nickname || x.name) === chaveNome(r.pessoa) || chaveNome(x.name).startsWith(chaveNome(r.pessoa)));
    if (!p?.whatsapp) { out.push(`segunda: ${r.pessoa} sem WhatsApp`); continue; }
    // toda segunda às 8h no horário dela, mesmo que segunda não seja dia de entrega (a Kim pediu)
    const l = localDe(p);
    if (l.dow !== 1 || l.hm < '08:00' || l.hm >= '12:00') continue;
    rows ??= (await loadEquipeAbertas(admin, hoje)).rows;
    const dela = rows.filter((d) => d.estado === 'aberta' && d.paraIds?.includes(p.id) && chaveNome(d.cliente) === chaveNome(r.cliente) && d.due && d.due <= hoje)
      .sort((a, b) => a.due!.localeCompare(b.due!));
    if (!dela.length) continue;
    const lista = dela.slice(0, 4).map((d) => `${d.title.replace(new RegExp(`^${r.cliente}\\s*·\\s*`, 'i'), '')} (prazo ${d.due === hoje ? 'hoje' : dm(d.due!)})`).join(' · ')
      + (dela.length > 4 ? ` e mais ${dela.length - 4}` : '');
    out.push(await enviarWhatsapp(admin, {
      chave: `segunda:${p.id}:${chaveNome(r.cliente)}:${l.ymd}`, tipo: 'demanda_cliente_fuso', modelo: 'demanda_cliente_fuso', para: p.whatsapp, profileId: p.id,
      params: [nome(p), r.cliente, lista, r.motivo, `${site()}/dashboard/demandas`],
    }));
  }
  return out;
}

/* ---------- Ponto: esqueceu de bater o início (30 min depois do horário) ou o fim (30 min depois) ---------- */
const mais30 = (hm: string) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + 30; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
async function lembretePonto(admin: SupabaseClient, eq: Eq) {
  const { data: ps } = await admin.from('profiles').select('id, sections').contains('sections', ['ponto']);
  const ids = new Set(((ps ?? []) as { id: string }[]).map((p) => p.id));
  const out: string[] = [];
  for (const p of eq.ps.filter((x) => ids.has(x.id) && x.whatsapp)) {
    const l = localDe(p);
    if (!(p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]).includes(l.dow)) continue;
    const { data } = await admin.from('ponto_registros').select('tipo').eq('profile_id', p.id).eq('dia', l.ymd);
    const tipos = new Set(((data ?? []) as { tipo: string }[]).map((r) => r.tipo));
    const horario = `${l.ini.replace(':00', 'h')} às ${l.fim.replace(':00', 'h')}`;
    let falta: 'entrada' | 'saida' | null = null;
    if (!tipos.has('entrada') && l.hm >= mais30(l.ini) && l.hm < l.fim) falta = 'entrada';
    else if (tipos.has('entrada') && !tipos.has('saida') && l.hm >= mais30(l.fim) && l.hm < '23:30') falta = 'saida';
    if (!falta) continue;
    out.push(await enviarWhatsapp(admin, {
      chave: `ponto:${p.id}:${l.ymd}:${falta}`, tipo: 'lembrete_ponto', modelo: 'lembrete_ponto', para: p.whatsapp, profileId: p.id,
      params: [nome(p), falta === 'entrada' ? 'o início do expediente' : 'o fim do expediente', horario, `${site()}/dashboard/ponto`],
    }));
  }
  return out;
}

/* ---------- Lembretes fixos combinados com a Kim (poucas vezes por semana, para não banalizar) ---------- */
const LEMBRETES_FIXOS = [
  {
    pessoa: 'Renata', cliente: 'Suzane Bressan', dias: [2, 5], hora: '10:00', // terça e sexta, 10h no horário dela
    texto: 'Olhe o grupo da Suzane e responda o que estiver pendente. Isso é para fazer todos os dias: este é só um lembrete',
  },
];
async function lembretesFixos(admin: SupabaseClient, eq: Eq) {
  const out: string[] = [];
  for (const r of LEMBRETES_FIXOS) {
    const p = eq.ps.find((x) => chaveNome(x.nickname || x.name) === chaveNome(r.pessoa) || chaveNome(x.name).startsWith(chaveNome(r.pessoa)));
    if (!p?.whatsapp) { out.push(`fixo: ${r.pessoa} sem WhatsApp`); continue; }
    const l = localDe(p);
    if (!r.dias.includes(l.dow) || l.hm < r.hora || l.hm >= '13:00') continue;
    const chave = `fixo:${p.id}:${chaveNome(r.cliente)}:${l.ymd}`;
    out.push(await enviarWhatsapp(admin, {
      chave, tipo: 'lembrete_fixo', modelo: 'tarefa_projeto', para: p.whatsapp, profileId: p.id,
      params: [nome(p), r.cliente, r.texto, 'todos os dias', `${site()}/dashboard/demandas`],
      payloads: [`lembrete:fazendo:${chave}`, `lembrete:feito:${chave}`],
    }));
  }
  return out;
}

/* ---------- Início do dia: clientes da Europa primeiro (pedido da Kim: Brenda, Suzane e os outros clientes de fora) ---------- */
const PRIORIDADE_EUROPA = ['Brenda'];
/** Trocar para true quando a Meta aprovar o modelo aprova_prioridade_europa_v1. */
const MODELO_EUROPA_APROVADO = false;
/**
 * Nos dias de trabalho da pessoa, logo no início do expediente dela (até 2h depois):
 * se ela tem demanda aberta de cliente de fora do Brasil (clients.pais) com prazo hoje ou atrasada,
 * manda uma vez por dia pedindo para começar por elas, entregar e enviar para a aprovação da cliente.
 * Modelo aprova_prioridade_europa_v1 (espaçado), com os botões "Tô fazendo" e "Feito".
 */
async function prioridadeCliente(admin: SupabaseClient, hoje: string, eq: Eq) {
  const out: string[] = [];
  let rows: Awaited<ReturnType<typeof loadEquipeAbertas>>['rows'] | null = null;
  let fora: Set<string> | null = null;
  for (const pessoa of PRIORIDADE_EUROPA) {
    const p = eq.ps.find((x) => chaveNome(x.nickname || x.name) === chaveNome(pessoa) || chaveNome(x.name).startsWith(chaveNome(pessoa)));
    if (!p?.whatsapp) { out.push(`prioridade: ${pessoa} sem WhatsApp`); continue; }
    const l = localDe(p);
    if (!(p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]).includes(l.dow)) continue;
    const [h, m] = l.ini.split(':').map(Number);
    const ate = `${String(Math.min(h + 2, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    if (l.hm < l.ini || l.hm >= ate) continue;
    if (!fora) {
      const { data } = await admin.from('clients').select('id, pais').eq('situacao', 'ativo');
      fora = new Set(((data ?? []) as { id: string; pais: string | null }[]).filter((c) => c.pais && !['BR', 'Brasil'].includes(c.pais)).map((c) => c.id));
    }
    rows ??= (await loadEquipeAbertas(admin, hoje)).rows;
    const delas = rows.filter((d) => d.estado === 'aberta' && d.paraIds?.includes(p.id) && d.clientId && fora!.has(d.clientId) && d.due && d.due <= l.ymd)
      .sort((a, b) => a.due!.localeCompare(b.due!));
    if (!delas.length) continue;
    const item = (d: (typeof delas)[number]) => {
      const t = d.title.replace(/⚠️\s*Prioridade\s*·\s*/gi, '')
        .replace(new RegExp(`${d.cliente.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*·\\s*`, 'gi'), '');
      return `${d.cliente}: ${t} (${d.due === l.ymd ? 'prazo hoje' : `atrasada, era ${dm(d.due!)}`})`;
    };
    const lista = delas.slice(0, 5).map(item).join(' · ') + (delas.length > 5 ? ` e mais ${delas.length - 5}` : '');
    const atrasada = delas[0].due! < l.ymd;
    const chave = `prioridade:${p.id}:${l.ymd}`;
    out.push(await enviarWhatsapp(admin, {
      // modelo espaçado (aprova_prioridade_europa_v1) ainda em aprovação na Meta: até aprovar, vai no lembrete já aprovado
      ...(MODELO_EUROPA_APROVADO
        ? { modelo: 'prioridade_europa' as const, params: [nome(p), lista, atrasada ? `${dm(delas[0].due!)} (atrasada)` : 'hoje', `${site()}/dashboard/demandas`] }
        : { modelo: 'tarefa_projeto' as const, params: [nome(p), 'clientes da Europa',
            `${nome(p)}, comece o dia por elas: ${lista}. Entregue e envie para a aprovação da cliente, porque elas estão em outro fuso (3 a 4 horas à frente do Brasil)`,
            atrasada ? `${dm(delas[0].due!)} (atrasada)` : 'hoje', `${site()}/dashboard/demandas`] }),
      chave, tipo: 'prioridade_cliente', para: p.whatsapp, profileId: p.id,
      payloads: [`lembrete:fazendo:${chave}`, `lembrete:feito:${chave}`],
    }));
  }
  return out;
}

/* ---------- "Aguardando retorno": no máximo 2 dias úteis (regra da Kim, 28/12) ----------
 * 1º e 2º dia útil depois de marcar: WhatsApp para a pessoa, uma vez por dia, "cobre fulano".
 * 3º dia útil: a espera acaba sozinha e a demanda volta como normal, com prazo hoje; se não entregar, amanhã já é atrasada.
 * A reabertura roda em vencerEsperas (chamada pela rotina, mesmo com o WhatsApp desligado). */
const ESPERA_TABELAS = [
  { t: 'tarefas', titulo: 'titulo', aberta: (q: any) => q.eq('status', 'fazendo') },
  { t: 'design_pedidos', titulo: 'nome', aberta: (q: any) => q.in('status', ['aguardando', 'fazendo']) },
  { t: 'roteiro_pedidos', titulo: 'nome', aberta: (q: any) => q.eq('status', 'fazendo') },
  { t: 'alteracao_etapas', titulo: 'name', aberta: (q: any) => q.eq('status', 'fazendo') },
] as const;
type EsperaRow = { id: string; profile_id: string | null; aguardando_de: string; aguardando_desde: string | null; titulo: string; tabela: string };

/** Dias úteis da pessoa entre o dia em que marcou (exclusive) e hoje (inclusive). */
function diasUteisEsperando(desde: string | null, hoje: string, dias: number[]) {
  if (!desde) return 99;
  let n = 0;
  for (let d = addDays(desde, 1); d <= hoje && n < 99; d = addDays(d, 1)) if (worksOn(dias, d)) n++;
  return n;
}

async function esperasAbertas(admin: SupabaseClient): Promise<EsperaRow[]> {
  const out: EsperaRow[] = [];
  for (const x of ESPERA_TABELAS) {
    const sel = x.t === 'alteracao_etapas' ? 'id, profile_id, aguardando_de, aguardando_desde, alteracoes(posts(title), clients(name))' : `id, profile_id, aguardando_de, aguardando_desde, ${x.titulo}, clients(name)`;
    const { data } = await x.aberta(admin.from(x.t).select(sel).not('aguardando_de', 'is', null));
    for (const r of (data ?? []) as Record<string, any>[]) {
      const a = one(r.alteracoes) as { posts: unknown; clients: unknown } | null;
      const cli = (one((a ? a.clients : r.clients) as { name: string } | null) as { name: string } | null)?.name;
      const tit = x.t === 'alteracao_etapas' ? `Alteração · ${(one(a?.posts as { title: string } | null) as { title: string } | null)?.title ?? ''}` : String(r[x.titulo] ?? '');
      out.push({ id: r.id, profile_id: r.profile_id, aguardando_de: String(r.aguardando_de).trim(), aguardando_desde: r.aguardando_desde, titulo: `${tit.trim()}${cli ? ` (${cli})` : ''}`, tabela: x.t });
    }
  }
  return out;
}

/** 3º dia útil de espera: tira o "aguardando" e a demanda volta com prazo hoje. */
export async function vencerEsperas(admin: SupabaseClient) {
  const hoje = todayYMD();
  const { data: ps } = await admin.from('profiles').select('id, delivery_days');
  const dias = new Map(((ps ?? []) as { id: string; delivery_days: number[] | null }[]).map((p) => [p.id, p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]]));
  const out: string[] = [];
  for (const r of await esperasAbertas(admin)) {
    const dd = dias.get(r.profile_id ?? '') ?? [1, 2, 3, 4, 5];
    if (!worksOn(dd, hoje) || diasUteisEsperando(r.aguardando_desde, hoje, dd) < 3) continue;
    const { error } = await admin.from(r.tabela).update({ aguardando_de: null, aguardando_desde: null, aguardando_cobrado: null, due_date: hoje }).eq('id', r.id).not('aguardando_de', 'is', null);
    if (error) { out.push(`espera ${r.id}: ${error.message}`); continue; }
    await admin.from('activity_logs').insert({ type: 'espera_vencida', actor: 'Aprova', action_text: `${r.titulo}: passou 2 dias úteis aguardando ${r.aguardando_de}. A demanda voltou como normal, com prazo hoje.` });
    out.push(`espera reaberta: ${r.titulo}`);
  }
  return out;
}

async function cobrarEsperas(admin: SupabaseClient, hoje: string, eq: Eq) {
  const out: string[] = [];
  for (const r of await esperasAbertas(admin)) {
    const p = r.profile_id ? eq.porId.get(r.profile_id) : null;
    if (!p?.whatsapp || !noExpediente(p)) continue;
    const dd = p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5];
    const dia = localDe(p).ymd;
    if (!worksOn(dd, dia)) continue;
    const n = diasUteisEsperando(r.aguardando_desde, dia, dd);
    if (n < 1 || n > 2) continue;
    const quando = n === 2 ? 'amanhã ela volta a contar normal, com prazo no dia' : 'você ainda tem mais 1 dia útil de espera';
    out.push(await enviarWhatsapp(admin, {
      chave: `espera:${r.id}:${dia}`, tipo: 'espera_cobrar', modelo: 'lembrete_parceiro', para: p.whatsapp, profileId: p.id,
      params: [nome(p), `a demanda "${r.titulo}" está aguardando ${r.aguardando_de} desde ${dm(r.aguardando_desde ?? dia)}. Cobre ${r.aguardando_de} hoje. Se o retorno não chegar, ${quando}`],
    }));
  }
  return out;
}

/* ---------- Reuniões marcadas no Aprova: etiqueta de reunião para a equipe (pedido da Kim) ----------
 * 3 momentos por pessoa: quando a reunião é marcada, às 8h do dia e 30 min antes (horário de Brasília).
 * Ligado em REUNIAO_DESDE: o aviso de "marcada" só sai para reuniões criadas depois disso (não manda tudo de uma vez).
 * Só para a equipe (nunca para o cliente); a Kim não recebe. */
const REUNIAO_DESDE = '2026-12-29T20:30:00Z';
const menos30 = (hm: string) => { const [h, m] = hm.split(':').map(Number); const t = Math.max(0, h * 60 + m - 30); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const horaTxt = (hm: string) => `${hm.replace(':00', 'h').replace(':', 'h')} (horário de Brasília)`;
async function reunioesEquipe(admin: SupabaseClient, hoje: string, hm: string, eq: Eq) {
  const { data } = await admin.from('reunioes_marcadas').select('id, dia, hora, titulo, participantes, created_at')
    .eq('status', 'marcada').gte('dia', hoje).lte('dia', addDays(hoje, 60));
  type R = { id: string; dia: string; hora: string; titulo: string; participantes: string[]; created_at: string };
  const out: string[] = [];
  for (const r of (data ?? []) as R[]) {
    const hora = r.hora.slice(0, 5);
    let momento: 'marcada' | 'dia' | 'antes' | null = null;
    if (r.dia === hoje && hm >= menos30(hora) && hm < hora) momento = 'antes';
    else if (r.dia === hoje && hm >= '08:00' && hm < menos30(hora)) momento = 'dia';
    else if (r.created_at >= REUNIAO_DESDE && Date.now() - Date.parse(r.created_at) < 3 * 3600e3 && r.dia > hoje) momento = 'marcada';
    if (!momento) continue;
    const quando = momento === 'antes' ? 'daqui a pouco, hoje' : r.dia === hoje ? 'hoje' : r.dia === addDays(hoje, 1) ? `amanhã (${dm(r.dia)})` : `no dia ${dm(r.dia)}`;
    for (const id of r.participantes) {
      const p = eq.porId.get(id);
      if (!p?.whatsapp || p.owner) continue;
      out.push(await enviarWhatsapp(admin, {
        chave: `reuniao:${r.id}:${id}:${momento}`, tipo: 'reuniao', modelo: 'reuniao', para: p.whatsapp, profileId: id,
        params: [nome(p), quando, horaTxt(hora), r.titulo],
      }));
    }
  }
  return out;
}

/* ---------- Kim: resumo das entregas da equipe (a cada 2 horas, pedido da Kim) ---------- */
const KIM_ID = 'd940e415-6a93-45ef-8f85-232e8f4bf2c4';
export const HORARIOS_ENTREGAS = ['10:00', '12:00', '14:00', '16:00', '18:00'];
const TIPO_TXT: Record<string, string> = { roteiro: 'roteiro', copy: 'copy', legenda: 'legenda', texto: 'texto', stories: 'stories' };
async function resumoEntregasKim(admin: SupabaseClient, eq: Eq) {
  const kim = eq.ps.find((p) => p.id === KIM_ID);
  if (!kim?.whatsapp) return ['entregas: Kim sem WhatsApp'];
  const l = agoraEm(fusoDoNumero(kim.whatsapp));
  if (l.dow > 5) return [];
  const h = HORARIOS_ENTREGAS.filter((x) => l.hm >= x).at(-1);
  if (!h || l.hm >= '20:00') return [];
  // desde o último resumo (no máximo 3 dias para trás)
  const { data: ult } = await admin.from('whatsapp_envios').select('created_at').eq('tipo', 'entregas_resumo').eq('profile_id', KIM_ID)
    .in('status', ['enviado', 'enviando']).order('created_at', { ascending: false }).limit(1);
  const desde = (ult as { created_at: string }[] | null)?.[0]?.created_at ?? new Date(Date.now() - 2 * 3600e3).toISOString();
  type Cli = { name: string } | { name: string }[] | null;
  const [tar, des, rot, alt, per, pla] = await Promise.all([
    admin.from('tarefas').select('titulo, profile_id, assignee_name, clients(name)').gt('delivered_at', desde),
    admin.from('design_pedidos').select('nome, profile_id, designer_name, clients(name)').gt('delivered_at', desde),
    admin.from('roteiro_pedidos').select('tipo, nome, profile_id, assignee_name, clients(name)').gt('delivered_at', desde),
    admin.from('alteracao_etapas').select('name, profile_id, alteracoes(clients(name))').gt('done_at', desde),
    admin.from('perfil_pedidos').select('nome, profile_id, assignee_name, clients(name)').gt('delivered_at', desde),
    admin.from('planejamentos').select('nome, profile_id, assignee_name, clients(name)').gt('delivered_at', desde),
  ]);
  const cli = (c: Cli) => one(c)?.name ?? '';
  const porPessoa = new Map<string, string[]>();
  const add = (pid: string | null, quem: string | null, oque: string) => {
    if (pid === KIM_ID) return;
    const p = eq.ps.find((x) => x.id === pid);
    const n = p ? nome(p) : firstName(quem || '') || 'Equipe';
    porPessoa.set(n, [...(porPessoa.get(n) ?? []), oque.replace(/\s+/g, ' ').trim()]);
  };
  const curto = (s: string) => (s.length > 70 ? `${s.slice(0, 67)}…` : s);
  for (const r of (tar.data ?? []) as unknown as { titulo: string; profile_id: string | null; assignee_name: string | null; clients: Cli }[]) add(r.profile_id, r.assignee_name, curto(r.titulo));
  for (const r of (des.data ?? []) as unknown as { nome: string | null; profile_id: string | null; designer_name: string | null; clients: Cli }[]) add(r.profile_id, r.designer_name, curto(`arte de ${cli(r.clients)}${r.nome ? ` (${r.nome})` : ''}`));
  for (const r of (rot.data ?? []) as unknown as { tipo: string; nome: string | null; profile_id: string | null; assignee_name: string | null; clients: Cli }[]) add(r.profile_id, r.assignee_name, curto(`${TIPO_TXT[r.tipo] ?? r.tipo} de ${cli(r.clients)}${r.nome ? ` (${r.nome})` : ''}`));
  for (const r of (alt.data ?? []) as unknown as { name: string | null; profile_id: string | null; alteracoes: { clients: Cli } | { clients: Cli }[] | null }[]) add(r.profile_id, r.name, `alteração de ${cli(one(r.alteracoes)?.clients ?? null)}`);
  for (const r of (per.data ?? []) as unknown as { nome: string | null; profile_id: string | null; assignee_name: string | null; clients: Cli }[]) add(r.profile_id, r.assignee_name, `perfil de ${cli(r.clients)}`);
  for (const r of (pla.data ?? []) as unknown as { nome: string | null; profile_id: string | null; assignee_name: string | null; clients: Cli }[]) add(r.profile_id, r.assignee_name, `planejamento de ${cli(r.clients)}`);
  if (!porPessoa.size) return [];
  const total = [...porPessoa.values()].reduce((s, x) => s + x.length, 0);
  let lista = [...porPessoa].sort((a, b) => b[1].length - a[1].length).map(([n, xs]) => `*${n}* (${xs.length}): ${xs.join('; ')}`).join(' · ');
  if (lista.length > 880) lista = `${lista.slice(0, 860)}… (veja o resto no Aprova)`;
  const hora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: fusoDoNumero(kim.whatsapp), hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(':', 'h');
  return [await enviarWhatsapp(admin, {
    chave: `entregas:${KIM_ID}:${l.ymd} ${h}`, tipo: 'entregas_resumo', modelo: 'entregas_resumo', para: kim.whatsapp, profileId: KIM_ID,
    params: [nome(kim), `${plural(total, 'entrega', 'entregas')} desde as ${hora(desde)}`, lista, `${site()}/dashboard/demandas`],
  })];
}
