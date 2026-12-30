import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { lerIcs, tipoDoTitulo } from './agenda-ics';
import { acharCliente } from './reunioes';
import { firstName, todayYMD } from './format';
import { addDays } from './alteracoes';
import { enviarTextoRaw, enviarWhatsapp, numeroWa, whatsappClientes, whatsappLigado } from './whatsapp';
import { chegouHora, horaDoCliente, noExpediente } from './expediente';

/*
 * Agenda dos clientes: reuniões mensais e captações.
 * A Kim e o João marcam na agenda compartilhada do Google "Clientes · Aguiar&Co", com o título
 * "Reunião mensal · Cliente" ou "Captação · Cliente". O Aprova lê essa agenda pelo endereço secreto iCal
 * (AGENDA_ICS_URL, na Vercel) a cada 10 minutos e:
 *  - 3 dias antes: pede a confirmação do cliente no WhatsApp (botões "Confirmo" / "Preciso remarcar")
 *  - "Preciso remarcar" → avisa a Kim e o João na hora
 *  - 24h sem resposta → avisa a Kim e o João
 *  - 1 dia antes: lembra a equipe (convidados do evento + estrategista do cliente)
 */

export type AgendaEvento = {
  id: string; uid: string; tipo: 'reuniao' | 'captacao'; client_id: string | null; titulo: string;
  inicio: string; fim: string | null; local: string; link: string; convidados: string[];
  status: 'agendado' | 'cancelado'; confirmacao: 'pendente' | 'confirmado' | 'remarcar';
  confirmacao_em: string | null; pedido_em: string | null;
};

export const TIPO_NOME = { reuniao: 'a reunião mensal', captacao: 'a captação' } as const;
const SUPERVISAO = () => (process.env.SUPERVISAO_EMAIL || 'supervisao@aguiareco.com.br').trim().toLowerCase();
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://aguiarco-aprova.vercel.app').replace(/\/$/, '');
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

/** Dia (YYYY-MM-DD) de um instante no horário de Brasília. */
export const diaBr = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));

/** "sexta, 15/01 às 14h" no fuso do cliente (Portugal pelo DDI 351; o resto, Brasília). */
export function quando(iso: string, whatsappCliente?: string | null) {
  const pt = (numeroWa(whatsappCliente) ?? '').startsWith('351');
  const tz = pt ? 'Europe/Lisbon' : 'America/Sao_Paulo';
  const d = new Date(iso);
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit' }).format(d).replace('-feira', '');
  const [h, m] = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).split(':');
  return `${dia} às ${h}h${m === '00' ? '' : m} (horário de ${pt ? 'Lisboa' : 'Brasília'})`;
}

export function onde(e: Pick<AgendaEvento, 'local' | 'link'>) {
  if (e.link) return `online, ${e.link}`;
  if (e.local) return e.local.replace(/\s*\n\s*/g, ', ');
  return 'o local está no convite';
}

/* ---------- Leitura da agenda compartilhada ---------- */
export async function sincronizarAgenda(admin: SupabaseClient) {
  const url = (process.env.AGENDA_ICS_URL ?? '').trim();
  if (!url) return 'AGENDA_ICS_URL não configurada';
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`agenda ${r.status}`);
  const agora = Date.now();
  const de = new Date(agora - 40 * 86400e3).toISOString(), ate = new Date(agora + 90 * 86400e3).toISOString();
  const evs = lerIcs(await r.text())
    .map((e) => ({ ...e, tipo: tipoDoTitulo(e.titulo) }))
    .filter((e): e is typeof e & { tipo: 'reuniao' | 'captacao' } => !!e.tipo && e.inicio >= de && e.inicio <= ate);
  const { data: cs } = await admin.from('clients').select('id, name');
  const clientes = (cs ?? []) as { id: string; name: string }[];
  const { data: antes } = await admin.from('agenda_eventos').select('uid, inicio, client_id').gte('inicio', de);
  const porUid = new Map(((antes ?? []) as { uid: string; inicio: string; client_id: string | null }[]).map((a) => [a.uid, a]));
  const agoraIso = new Date().toISOString();
  for (const e of evs) {
    const nomeCliente = e.titulo.split(/[·•|\-–—:]/).slice(1).join(' ').trim() || e.titulo;
    const old = porUid.get(e.uid);
    const mudouHorario = !!old && new Date(old.inicio).getTime() !== new Date(e.inicio).getTime();
    await admin.from('agenda_eventos').upsert({
      uid: e.uid, tipo: e.tipo, titulo: e.titulo, inicio: e.inicio, fim: e.fim, local: e.local, link: e.link,
      convidados: e.convidados, status: e.cancelado ? 'cancelado' : 'agendado', visto_em: agoraIso, updated_at: agoraIso,
      client_id: acharCliente(nomeCliente, clientes) ?? acharCliente(e.titulo, clientes) ?? old?.client_id ?? null,
      // remarcou na agenda: o cliente precisa confirmar o novo horário
      ...(mudouHorario ? { confirmacao: 'pendente', confirmacao_em: null, pedido_em: null } : {}),
    }, { onConflict: 'uid' });
  }
  // apagado da agenda: cancelado (só os futuros, o passado fica como histórico)
  const vistos = new Set(evs.map((e) => e.uid));
  const sumiram = [...porUid.keys()].filter((uid) => !vistos.has(uid));
  if (sumiram.length) await admin.from('agenda_eventos').update({ status: 'cancelado', updated_at: agoraIso }).in('uid', sumiram).gt('inicio', agoraIso);
  return `${evs.length} eventos`;
}

/* ---------- Avisos no WhatsApp ---------- */
type Pessoa = { id: string; name: string; nickname: string | null; whatsapp: string | null; owner: boolean | null; email: string | null; delivery_days: number[] | null; delivery_hours: string | null };
type Cli = { id: string; name: string; contact_name: string | null; whatsapp: string | null; strategist_id: string | null; situacao: string | null };
const nome = (p: { name: string; nickname?: string | null }) => firstName(p.nickname || p.name);

async function pessoas(admin: SupabaseClient) {
  const { data } = await admin.from('profiles').select('id, name, nickname, whatsapp, owner, email, delivery_days, delivery_hours');
  const ps = (data ?? []) as Pessoa[];
  // Kim e João: quem marca as reuniões e precisa saber quando algo dá errado
  const acompanham = [ps.find((p) => (p.email ?? '').trim().toLowerCase() === SUPERVISAO()), ps.find((p) => p.owner)]
    .filter((p, i, a): p is Pessoa => !!p?.whatsapp && a.findIndex((x) => x?.id === p.id) === i);
  return { ps, acompanham };
}

async function eventoComCliente(admin: SupabaseClient, id: string) {
  const { data } = await admin.from('agenda_eventos').select('*, clients(id, name, contact_name, whatsapp, strategist_id, situacao)').eq('id', id).maybeSingle();
  if (!data) return null;
  const { clients, ...ev } = data as AgendaEvento & { clients: Cli | Cli[] | null };
  return { ev: ev as AgendaEvento, c: one(clients) };
}

/** Aviso para a Kim e o João: cliente pediu para remarcar, ou não respondeu em 24h. */
async function avisarAtencao(admin: SupabaseClient, ev: AgendaEvento, c: Cli | null, motivo: 'remarcar' | 'sem_resposta') {
  const { acompanham } = await pessoas(admin);
  const out: string[] = [];
  const txt = motivo === 'remarcar' ? 'O cliente pediu para remarcar. Combine um novo horário e mude o evento na agenda compartilhada'
    : 'O cliente ainda não respondeu a confirmação enviada ontem. Vale chamar no WhatsApp oficial';
  for (const p of acompanham) out.push(await enviarWhatsapp(admin, {
    chave: `agenda:${motivo}:${ev.id}:${ev.inicio}:${p.id}`, tipo: 'agenda_atencao', modelo: 'agenda_atencao', para: p.whatsapp, profileId: p.id, clientId: c?.id ?? null,
    params: [nome(p), TIPO_NOME[ev.tipo], c?.name ?? ev.titulo, quando(ev.inicio), txt, `${site()}/dashboard/agenda`],
    adiar: !noExpediente(p), // fora do expediente: sai quando a pessoa começar a trabalhar
  }));
  return out;
}

export async function dispararAgenda(admin: SupabaseClient) {
  if (!whatsappLigado()) return [];
  const hoje = todayYMD();
  const agora = Date.now();
  const { data } = await admin.from('agenda_eventos').select('*, clients(id, name, contact_name, whatsapp, strategist_id, situacao)')
    .eq('status', 'agendado').gt('inicio', new Date(agora).toISOString()).lte('inicio', new Date(agora + 5 * 86400e3).toISOString()).order('inicio');
  const evs = ((data ?? []) as (AgendaEvento & { clients: Cli | Cli[] | null })[]).map(({ clients, ...ev }) => ({ ev: ev as AgendaEvento, c: one(clients) }));
  const out: string[] = [];
  const eq = await pessoas(admin);

  for (const { ev, c } of evs) {
    const dia = diaBr(ev.inicio);
    const horas = (new Date(ev.inicio).getTime() - agora) / 3600e3;

    // 3 dias antes (ou assim que entrar na agenda, se marcado em cima da hora): confirmação do cliente
    if (whatsappClientes() && c && ev.confirmacao === 'pendente' && !ev.pedido_em && dia <= addDays(hoje, 3) && horas >= 20 && horaDoCliente(c.whatsapp)) {
      if (!c.whatsapp) out.push(`agenda: ${c.name} sem WhatsApp`);
      else {
        const r = await enviarWhatsapp(admin, {
          chave: `agenda:confirmar:${ev.id}:${ev.inicio}`, tipo: 'agenda_confirmar', modelo: 'agenda_confirmar_v3', para: c.whatsapp, clientId: c.id,
          params: [firstName(c.contact_name || c.name), TIPO_NOME[ev.tipo], quando(ev.inicio, c.whatsapp), onde(ev)],
          payloads: [`agenda:confirmo:${ev.id}`, `agenda:remarcar:${ev.id}`],
        });
        out.push(r);
        await admin.from('agenda_eventos').update({ pedido_em: new Date().toISOString() }).eq('id', ev.id);
      }
    }

    // 24h sem resposta: Kim e João
    if (ev.confirmacao === 'pendente' && ev.pedido_em && agora - new Date(ev.pedido_em).getTime() > 24 * 3600e3)
      out.push(...(await avisarAtencao(admin, ev, c, 'sem_resposta')));

    // 1 dia antes: equipe (convidados + estrategista do cliente)
    if (dia === addDays(hoje, 1)) {
      const emails = new Set(ev.convidados.map((e) => e.toLowerCase()));
      const time = eq.ps.filter((p) => (p.email && emails.has(p.email.trim().toLowerCase())) || p.id === c?.strategist_id);
      const status = ev.confirmacao === 'confirmado' ? 'o cliente confirmou' : ev.confirmacao === 'remarcar' ? 'o cliente pediu para remarcar' : whatsappClientes() ? 'o cliente ainda não confirmou' : 'confirme com o cliente pelo WhatsApp da agência';
      for (const p of time) {
        if (!p.whatsapp) { out.push(`agenda: ${p.name} sem WhatsApp`); continue; }
        if (!chegouHora(p, '10:00')) continue;
        out.push(await enviarWhatsapp(admin, {
          chave: `agenda:equipe:${ev.id}:${ev.inicio}:${p.id}`, tipo: 'agenda_equipe', modelo: 'agenda_equipe', para: p.whatsapp, profileId: p.id, clientId: c?.id ?? null,
          params: [nome(p), TIPO_NOME[ev.tipo], c?.name ?? ev.titulo, quando(ev.inicio), onde(ev), status],
        }));
      }
    }
  }
  return out;
}

/* ---------- Resposta do cliente pelos botões (webhook) ---------- */
export async function respostaAgenda(admin: SupabaseClient, payload: string, de: string) {
  const [, acao, id] = payload.split(':');
  const x = await eventoComCliente(admin, id);
  if (!x) return;
  const { ev, c } = x;
  if (ev.status === 'cancelado' || new Date(ev.inicio).getTime() < Date.now()) {
    await enviarTextoRaw(de, 'Esse horário não está mais na nossa agenda. Qualquer dúvida, fale com a gente no WhatsApp oficial (11) 93925-8066: https://wa.me/5511939258066').catch(() => undefined);
    return;
  }
  const confirmo = acao === 'confirmo';
  await admin.from('agenda_eventos').update({ confirmacao: confirmo ? 'confirmado' : 'remarcar', confirmacao_em: new Date().toISOString() }).eq('id', id);
  if (c) await admin.from('activity_logs').insert({
    client_id: c.id, type: 'agenda', actor: c.name, meta: 'WhatsApp do Aprova',
    action_text: `${confirmo ? 'Confirmou' : 'Pediu para remarcar'} ${TIPO_NOME[ev.tipo]} de ${quando(ev.inicio)}`,
  });
  await enviarTextoRaw(de, confirmo
    ? `Confirmado! ✅ Até ${quando(ev.inicio, c?.whatsapp)}.`
    : 'Tudo bem! Já avisei a equipe, e a gente te chama no WhatsApp oficial (11) 93925-8066 para combinar um novo horário.').catch(() => undefined);
  if (!confirmo) await avisarAtencao(admin, ev, c, 'remarcar');
}
