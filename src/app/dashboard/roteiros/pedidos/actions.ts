'use server';

import { envioDireto } from '@/lib/envio-direto';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { assuntoUrgente, vaiParaResumo } from '@/lib/email-politica';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { enfileirarEmail } from '@/lib/email-fila';
import { currentViewer } from '@/lib/auth';
import { sendResendEmail } from '@/lib/ideias-email';
import { desviarDoEmail } from '@/lib/aviso-equipe';
import { checkCarga, loadCarga } from '@/lib/carga-server';
import { diaCheio, naDia } from '@/lib/carga';
import { perguntaLegenda } from '@/lib/pedidos-roteiro';
import { dayLabel, nextWorkday, worksOn } from '@/lib/alteracoes';
import { currentMonth, firstName, monthLabel, todayYMD } from '@/lib/format';
import {
  TIPOS, filledItems, fixoPeriod, pedidoTitle, periodoLabel, roteiroAutonomo, soDoc, tipoOf, writerName,
  type DepoisDesign, type PedidoRoteiro, type PedidoTipo, type RoteiroItem,
} from '@/lib/pedidos-roteiro';
import { limparFormatos, type DesignFormato } from '@/lib/design';
import { DESIGN_SELECT, normDesign } from '@/lib/design-server';
import { notifyDesigner } from '@/lib/design-mail';
import { equipeToda } from '@/lib/equipe-server';
import { baixarArte, criarPostComArte, driveRefDe } from '@/lib/drive-post';
import { enviarArteDireto } from '@/app/dashboard/design/actions';

type Result = { ok: true; warning?: string; enviarCliente?: string; entrega?: string } | { ok: false; error: string };
type Supa = Awaited<ReturnType<typeof createClient>>;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SELECT = '*, clients(id, name, logo_url)';

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  return { ...v.real, reviewer: v.real.owner || v.real.sections.includes('alteracoes') };
}
type Me = NonNullable<Awaited<ReturnType<typeof me>>>;
/** Quem confere a entrega: Kim/João (pedido deles ou demanda fixa) ou quem pediu (pedido entre a equipe). */
const canReview = (u: Me, p: Pick<PedidoRoteiro, 'peer' | 'created_by'>) => (p.peer ? p.created_by === u.id || u.reviewer : u.reviewer);

async function siteUrl() {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, '');
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
}
function refresh() {
  revalidatePath('/dashboard/roteiros/pedidos');
  revalidatePath('/dashboard/demandas');
  revalidatePath('/dashboard', 'layout');
}
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

async function loadPedido(supabase: Supa, id: string) {
  const { data } = await supabase.from('roteiro_pedidos').select(SELECT).eq('id', id).maybeSingle();
  return data as PedidoRoteiro | null;
}

/** Prazo mais cedo das artes pedidas a partir deste texto (a legenda precisa ficar antes). */
async function prazoArte(supabase: Supa, pedidoId: string) {
  const { data } = await supabase.from('design_pedidos').select('due_date').eq('pedido_id', pedidoId).neq('status', 'cancelado').not('due_date', 'is', null).order('due_date').limit(1);
  return (data?.[0]?.due_date as string | undefined) ?? null;
}

/** E-mail simples no padrão do Aprova. Falha no e-mail nunca desfaz nada: volta como aviso. */
async function mail(supabase: Supa, profileId: string | null, o: { tag: string; subject: string; lead: string; extra?: string; button: string; path: string; foot: string; key: string; due?: string | null }) {
  if (!profileId) return undefined;
  // menos e-mails: pedido sem pressa entra no resumo do dia; urgente sai na hora com 🚨
  if (vaiParaResumo(o)) return undefined;
  // um e-mail por dia: com WhatsApp, ajuste vai por lá e o resto entra no resumo do dia (aviso-equipe)
  if (await desviarDoEmail(profileId, o).catch(() => false)) return undefined;
  o = { ...o, subject: assuntoUrgente(o) };
  const { data } = await supabase.from('profiles').select('name, nickname, email').eq('id', profileId).maybeSingle();
  const who = data as { name: string; nickname: string | null; email: string | null } | null;
  if (!who?.email) return `${who?.name ?? 'A pessoa'} não tem e-mail cadastrado.`;
  const url = `${await siteUrl()}${o.path}`;
  const html = `<!doctype html><html><body style="margin:0;background:#F7F6F4;font-family:Poppins,Arial,sans-serif;color:#2C2C2C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #E8E4E0;border-radius:14px;overflow:hidden">
<tr><td style="background:#2C2C2C;color:#fff;padding:18px 22px;font-size:20px;font-weight:300">Aguiar<b style="font-weight:600">&amp;co</b> <span style="font-size:11px;letter-spacing:3px;color:#E1CABA;margin-left:8px">${esc(o.tag)}</span></td></tr>
<tr><td style="padding:22px;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px">Oi, ${esc(writerName(who))}!</p>
<div style="background:#F3EAE3;border-radius:10px;padding:12px 14px;margin:0 0 14px">${esc(o.lead)}</div>
${o.extra ? `<div style="background:#FFF3E0;border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:14px;white-space:pre-wrap">${esc(o.extra)}</div>` : ''}
<p style="margin:16px 0 10px"><a href="${esc(url)}" style="display:inline-block;background:#E1CABA;color:#2C2C2C;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:999px">${esc(o.button)}</a></p>
<p style="margin:0;font-size:12.5px;color:#8C8781">${esc(o.foot)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [`Oi, ${writerName(who)}!`, '', o.lead, o.extra ?? '', '', `${o.button}: ${url}`].filter(Boolean).join('\n');
  try {
    // pela fila: e-mails seguidos viram um só e, fora do expediente, esperam a pessoa começar
    const admin = createAdminClient();
    if (admin && await enfileirarEmail(admin, { profileId, to: who.email, tag: o.tag, subject: o.subject, html, text, key: `${o.key}-${Date.now()}` })) return undefined;
    await sendResendEmail({ to: [who.email], subject: o.subject, html, text }, `${o.key}-${Date.now()}`);
    return undefined;
  } catch (e) {
    return `Ficou registrado, mas o e-mail não saiu: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/** Para quem vai escrever: pedido novo ou ajuste pedido. */
function notifyWriter(supabase: Supa, p: PedidoRoteiro, kind: 'nova' | 'volta', by: string) {
  const t = TIPOS[tipoOf(p.tipo)];
  const what = pedidoTitle(p);
  const prazo = p.due_date ? ` Prazo: ${dayLabel(p.due_date, true)}.` : '';
  return mail(supabase, p.profile_id, {
    tag: kind === 'volta' ? 'AJUSTE PEDIDO' : `${t.many.toUpperCase()} PARA ESCREVER`,
    subject: kind === 'volta' ? `Ajuste pedido: ${what}` : `${t.label} para escrever: ${what}${p.due_date ? ` · prazo ${dayLabel(p.due_date)}` : ''}`,
    lead: kind === 'volta' ? `${firstName(by)} conferiu ${what} e pediu um ajuste.${prazo}` : `${firstName(by)} pediu ${what} para você.${prazo}`,
    extra: kind === 'volta' ? (p.back_note ? `Recado: ${p.back_note}` : '') : [
      p.objetivo ? `Objetivo: ${p.objetivo}` : '',
      p.periodo_inicio || p.periodo_fim ? `Sequência: ${periodoLabel(p.periodo_inicio, p.periodo_fim)}` : '',
      p.links ? `Material e links: ${p.links}` : '',
      p.briefing ? `Briefing: ${p.briefing}` : '',
    ].filter(Boolean).join('\n'),
    button: 'Abrir minhas demandas', path: '/dashboard/demandas',
    foot: p.peer ? 'Quando terminar, entregue pelo Aprova: volta para quem pediu.' : 'Quando terminar, entregue pelo Aprova. Passa pela revisão da Kim ou do João antes de ir para o cliente.',
    key: `pedido-${p.id}-${kind}`, due: p.due_date,
  });
}

/** Para quem pediu: chegou a entrega. */
function notifyRequester(supabase: Supa, p: PedidoRoteiro) {
  const what = pedidoTitle(p);
  return mail(supabase, p.created_by, {
    tag: 'ENTREGA RECEBIDA',
    subject: `Chegou: ${what} (${p.assignee_name || 'equipe'})`,
    lead: `${p.assignee_name || 'A equipe'} entregou ${what}.${p.due_date ? ` O prazo era ${dayLabel(p.due_date, true)}.` : ''}`,
    extra: p.entrega_note ? `Recado: ${p.entrega_note}` : '',
    button: p.peer ? 'Ver o que chegou' : 'Revisar agora',
    path: p.peer ? '/dashboard/demandas' : '/dashboard/roteiros/pedidos?aba=revisar',
    foot: p.peer ? 'Confira e marque como recebido, ou peça ajuste.' : 'Confira, ajuste o texto se quiser e envie para o cliente.',
    key: `pedido-${p.id}-entregue`,
  });
}

/**
 * Pedir um texto. Kim/João pedem para a equipe (passa pela revisão deles);
 * as meninas pedem umas para as outras (volta para quem pediu).
 */
export async function createPedido(input: {
  /** nome da demanda (opcional) */ nome?: string;
  tipo: PedidoTipo; clientId: string | null; profileId: string; quantidade: number; refMonth: string | null;
  due: string; briefing: string; material: string;
  /** direcionamento de stories */
  objetivo?: string; periodoInicio?: string | null; periodoFim?: string | null; links?: string;
  /** "Muito urgente": libera o dia em que a pessoa já está no limite */
  urgente?: boolean;
  /** legenda pedida a partir de um texto entregue: o prazo dela fica antes do prazo da arte */
  origemId?: string | null;
  /** esteira: quando o texto for entregue, já vai para a designer */
  depois?: { profileId: string; formatos: DesignFormato[]; publishDate: string; due: string; observacoes: string; urgente?: boolean } | null;
}): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const tipo = tipoOf(input.tipo);
  const q = Math.round(Number(input.quantidade));
  if (tipo === 'roteiro' && !input.clientId) return { ok: false, error: 'Escolha o cliente.' };
  if (!input.profileId) return { ok: false, error: 'Escolha quem faz.' };
  if (input.profileId === u.id) return { ok: false, error: 'Escolha outra pessoa: o pedido é para alguém da equipe.' };
  if (!(q >= 1 && q <= 60)) return { ok: false, error: 'Quantidade entre 1 e 60.' };
  if (!input.due || !YMD.test(input.due)) return { ok: false, error: 'Escolha o prazo para receber.' };
  const ref = input.refMonth && MONTH.test(input.refMonth) ? input.refMonth : input.due.slice(0, 7);
  const stories = tipo === 'stories';
  const ini = stories && input.periodoInicio && YMD.test(input.periodoInicio) ? input.periodoInicio : null;
  const fim = stories && input.periodoFim && YMD.test(input.periodoFim) ? input.periodoFim : null;
  if (stories) {
    if (!input.clientId) return { ok: false, error: 'Escolha o cliente.' };
    if (!(input.objetivo ?? '').trim()) return { ok: false, error: 'Escreva o objetivo da sequência.' };
    if (!ini || !fim) return { ok: false, error: 'Escolha o período da sequência (data inicial e final).' };
    if (fim < ini) return { ok: false, error: 'A data final do período vem antes da inicial.' };
  }
  try {
    const supabase = await createClient();
    const { data: prof } = await supabase.from('profiles').select('name, nickname, delivery_days').eq('id', input.profileId).maybeSingle();
    // direcionamento de stories: o prazo precisa cair num dia em que a pessoa entrega
    const days = ((prof as { delivery_days?: number[] | null } | null)?.delivery_days) ?? [1, 2, 3, 4, 5];
    if (stories && !worksOn(days, input.due)) {
      return { ok: false, error: `${prof ? writerName(prof as { name: string; nickname: string | null }) : 'A pessoa'} não entrega ${dayLabel(input.due, true)}. Escolha outro prazo.` };
    }
    // legenda de um texto entregue: precisa ficar pronta antes da arte
    if (input.origemId) {
      const { data: orig } = await supabase.from('roteiro_pedidos').select('id, profile_id, created_by, status').eq('id', input.origemId).maybeSingle();
      if (!orig) return { ok: false, error: 'Texto de origem não encontrado.' };
      if (!(orig.profile_id === u.id || orig.created_by === u.id || u.reviewer)) return { ok: false, error: 'Só quem fez o texto (ou a Kim e o João) pede a legenda.' };
      const antes = await prazoArte(supabase, input.origemId);
      if (antes && input.due >= antes) return { ok: false, error: `A legenda precisa ficar pronta antes da arte (prazo da arte: ${dayLabel(antes, true)}).` };
    }
    // limite de demandas por dia
    const cheio = await checkCarga(supabase, [{ profileId: input.profileId, due: input.due, name: prof ? writerName(prof as { name: string; nickname: string | null }) : 'A pessoa' }], !!input.urgente);
    if (cheio) return { ok: false, error: cheio };
    // esteira: depois do texto, a arte (fica guardada e vai para a designer quando o texto for entregue)
    let depois: DepoisDesign | null = null;
    if (input.depois) {
      const d = input.depois;
      const formatos = limparFormatos(d.formatos);
      if (!input.clientId) return { ok: false, error: 'Para seguir para design, escolha o cliente.' };
      if (!d.profileId) return { ok: false, error: 'Escolha a designer que entrega depois.' };
      if (!formatos.length) return { ok: false, error: 'Escolha o formato da arte.' };
      if (!YMD.test(d.publishDate ?? '')) return { ok: false, error: 'Escolha a data de publicação da arte.' };
      if (!YMD.test(d.due ?? '')) return { ok: false, error: 'Escolha o prazo da arte.' };
      if (d.due <= input.due) return { ok: false, error: `O prazo da arte precisa ser depois do prazo do texto (${dayLabel(input.due, true)}).` };
      if (d.due > d.publishDate) return { ok: false, error: 'O prazo da arte fica depois da publicação.' };
      const { data: des } = await supabase.from('profiles').select('name, nickname, does_design').eq('id', d.profileId).maybeSingle();
      if (!des || !(des as { does_design?: boolean }).does_design) return { ok: false, error: 'Escolha uma designer da lista.' };
      const nomeDes = writerName(des as { name: string; nickname: string | null });
      const cheioDes = await checkCarga(supabase, [{ profileId: d.profileId, due: d.due, name: nomeDes }], !!d.urgente);
      if (cheioDes) return { ok: false, error: cheioDes };
      depois = { profile_id: d.profileId, designer_name: nomeDes, formatos, publish_date: d.publishDate, due_date: d.due,
        observacoes: (d.observacoes ?? '').trim().slice(0, 4000), urgente: !!d.urgente, design_id: null };
    }
    const { data, error } = await supabase.from('roteiro_pedidos').insert({ nome: String(input.nome ?? '').trim().slice(0, 120), 
      tipo, client_id: input.clientId || null, profile_id: input.profileId,
      assignee_name: prof ? writerName(prof as { name: string; nickname: string | null }) : '',
      quantidade: stories ? 1 : q, ref_month: ref, due_date: input.due, briefing: input.briefing.trim().slice(0, 4000),
      material: input.material.trim().slice(0, 200), peer: !u.reviewer,
      ...(stories ? {
        objetivo: (input.objetivo ?? '').trim().slice(0, 1000), periodo_inicio: ini, periodo_fim: fim,
        links: (input.links ?? '').trim().slice(0, 4000),
      } : {}),
      created_by: u.id, created_by_name: u.name,
      ...(input.origemId ? { origem_id: input.origemId } : {}),
      ...(depois ? { depois } : {}),
    }).select(SELECT).single();
    if (error) throw error;
    const warning = await notifyWriter(supabase, data as PedidoRoteiro, 'nova', u.name);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/**
 * Esteira copy → design: o texto foi entregue, então a arte que estava esperando vai para a designer
 * (com o link do Doc). Quem confere a arte e manda ao cliente é quem pediu o texto.
 */
async function soltarArte(supabase: Supa, p: PedidoRoteiro, d: DepoisDesign, by: string): Promise<string | undefined> {
  try {
    // o texto chegou atrasado: a arte não pode nascer vencida (nem para hoje) para a designer.
    // Vai para o próximo dia útil dela.
    const hoje = todayYMD();
    let due = d.due_date;
    if (due <= hoje) {
      const { data: pd } = await supabase.from('profiles').select('delivery_days').eq('id', d.profile_id).maybeSingle();
      const dias = (pd as { delivery_days?: number[] | null } | null)?.delivery_days;
      const ds = dias?.length ? dias : [1, 2, 3, 4, 5];
      // próximo dia útil dela que ainda tem espaço (limite por dia)
      due = nextWorkday(ds, hoje);
      for (let i = 0; i < 10 && (await checkCarga(supabase, [{ profileId: d.profile_id, due, name: d.designer_name }], false)); i++) due = nextWorkday(ds, due);
    }
    const { data, error } = await supabase.from('design_pedidos').insert({
      pedido_id: p.id, client_id: p.client_id, doc_url: p.doc_url,
      profile_id: d.profile_id, designer_name: d.designer_name, nome: (p.nome ?? '').trim().slice(0, 120),
      formato: d.formatos[0], formatos: d.formatos, publish_date: d.publish_date, due_date: due,
      referencias: '', observacoes: [d.observacoes, p.briefing ? `Briefing do texto: ${p.briefing}` : ''].filter(Boolean).join('\n\n').slice(0, 4000),
      created_by: p.created_by, created_by_name: p.created_by_name || by,
    }).select(DESIGN_SELECT).single();
    if (error) throw error;
    await supabase.from('roteiro_pedidos').update({ depois: { ...d, design_id: data.id } }).eq('id', p.id);
    return await notifyDesigner(supabase, normDesign(data as Record<string, unknown>), 'nova', p.created_by_name || by);
  } catch (e) {
    return `O texto foi entregue, mas a arte não foi para ${d.designer_name}: ${e instanceof Error ? e.message : String(e)}. Use “Enviar para design”.`;
  }
}

/** Quem escreve salva o rascunho ou entrega (avisa quem pediu por e-mail). */
/**
 * Calendário entregue sem legenda: demanda de legenda para a Duda, no dia mais leve dela entre os próximos
 * 5 dias de trabalho (e antes da arte, se a arte já tem prazo). Devolve um aviso quando não dá.
 */
async function legendaParaDuda(supabase: Supa, cur: PedidoRoteiro, doc: string, quem: string): Promise<string | undefined> {
  const { data: d } = await supabase.from('profiles').select('id, name, nickname, delivery_days').or('nickname.ilike.duda,name.ilike.eduarda%').limit(1).maybeSingle();
  const duda = d as { id: string; name: string; nickname: string | null; delivery_days: number[] | null } | null;
  if (!duda) return 'Não encontrei a Duda no Aprova para pedir as legendas. Avise a Kim.';
  if (duda.id === cur.profile_id) return undefined; // a própria Duda fez o calendário
  const { data: ja } = await supabase.from('roteiro_pedidos').select('id').eq('origem_id', cur.id).eq('tipo', 'legenda').neq('status', 'cancelado').limit(1);
  if (ja?.length) return undefined;
  const dias = duda.delivery_days?.length ? duda.delivery_days : [1, 2, 3, 4, 5];
  const antes = await prazoArte(supabase, cur.id);
  const carga = await loadCarga(supabase, [duda.id]);
  const opcoes: string[] = [];
  for (let x = nextWorkday(dias, todayYMD()); opcoes.length < 5; x = nextWorkday(dias, x)) {
    if (antes && x >= antes) break;
    opcoes.push(x);
  }
  const livres = opcoes.filter((x) => !diaCheio(carga, duda.id, x));
  // o dia mais leve (empate: o mais cedo), para a Duda não ficar sobrecarregada
  const leve = (xs: string[]) => [...xs].sort((a, b) => naDia(carga, duda.id, a) - naDia(carga, duda.id, b) || a.localeCompare(b))[0];
  // a legenda vem SEMPRE antes da arte (pedido da Kim): sem dia livre antes dela, entra como urgente no dia mais leve antes da arte
  const urgente = !livres.length && opcoes.length > 0;
  const due = leve(livres) ?? leve(opcoes);
  if (!due) return `A Duda não tem dia livre antes da arte${antes ? ` (${dayLabel(antes)})` : ''} para as legendas de ${cur.clients?.name ?? 'o cliente'}. Avise a Kim.`;
  const cli = cur.clients?.name ?? 'o cliente';
  const nome = (cur.nome || '').replace(/^⚠️\s*Prioridade\s*·\s*/u, '').replace(/^Calendário de conteúdo/i, 'Legendas do calendário').trim();
  const r = await createPedido({
    nome: `${nome || 'Legendas do calendário'} (${cli})`.slice(0, 200), tipo: 'legenda', clientId: cur.client_id, profileId: duda.id, quantidade: 1, refMonth: cur.ref_month, due,
    briefing: [
      `Oi, Duda! ${quem} entregou o calendário de conteúdo de ${cli} sem as legendas. As legendas ficam com você.`,
      'O que fazer: escreva a legenda de cada post direto no documento do calendário (link no material), embaixo de cada "Legenda:". Leia o grupo da cliente antes, para seguir o que ela pediu, e use o texto da arte e o material de cada post como base. Legenda com CTA e hashtags.',
      'Quando terminar todas, entregue aqui no Aprova.',
    ].join('\n\n'),
    material: doc.slice(0, 200), origemId: cur.id, urgente,
  });
  return r.ok ? r.warning : `Não deu para pedir as legendas para a Duda: ${r.error}`;
}

export async function savePedido(input: { id: string; itens: RoteiroItem[]; docUrl: string; note: string; deliver: boolean; /** calendário: os posts foram entregues sem legenda */ semLegenda?: boolean }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const itens = (input.itens ?? []).slice(0, 60).map((i) => ({ title: String(i.title ?? '').slice(0, 200), content: String(i.content ?? '').slice(0, 20000) }));
  const doc = (input.docUrl ?? '').trim();
  if (doc && !/^https?:\/\//i.test(doc)) return { ok: false, error: 'O link do documento precisa começar com https://.' };
  if (input.deliver && !filledItems(itens).length && !doc) return { ok: false, error: 'Escreva pelo menos um texto ou cole o link do documento.' };
  try {
    const supabase = await createClient();
    const cur = await loadPedido(supabase, input.id);
    if (!cur) return { ok: false, error: 'Pedido não encontrado.' };
    if (cur.status !== 'fazendo') return { ok: false, error: 'Este pedido já foi entregue.' };
    if (cur.profile_id !== u.id && !u.reviewer) return { ok: false, error: 'Este pedido é de outra pessoa.' };
    // direcionamento de stories: feito no Google Docs; no Aprova só o link (obrigatório para entregar)
    if (soDoc(cur.tipo) && input.deliver && !doc) return { ok: false, error: 'Cole o link do Google Doc para marcar como entregue.' };
    // esteira: a designer faz a arte a partir do Doc
    const esteira = input.deliver && cur.depois && !cur.depois.design_id ? cur.depois : null;
    if (esteira && !doc) return { ok: false, error: `Cole o link do Google Doc: depois do texto, a arte vai para ${esteira.designer_name} e ela faz a partir do Doc.` };
    const now = new Date().toISOString();
    const values = {
      itens: soDoc(cur.tipo) ? [] : itens, doc_url: doc, entrega_note: (input.note ?? '').trim().slice(0, 2000), updated_at: now,
      ...(input.deliver ? { historico: [...(cur.historico ?? []), { tipo: 'entrega' as const, quem: u.name, texto: (input.note ?? '').trim().slice(0, 2000), em: now }] } : {}),
      // roteiro autônomo: não passa pela revisão, quem escreveu já envia para o cliente
      ...(input.deliver ? (roteiroAutonomo(cur) && !cur.peer && cur.client_id ? { status: 'enviado' as const, delivered_at: now, sent_at: now } : { status: 'revisao' as const, delivered_at: now }) : {}),
    };
    const { error } = await supabase.from('roteiro_pedidos').update(values).eq('id', input.id);
    if (error) throw error;
    let warning = input.deliver ? await notifyRequester(supabase, { ...cur, ...values }) : undefined;
    if (esteira) warning = (await soltarArte(supabase, { ...cur, doc_url: doc }, esteira, u.name)) ?? warning;
    // calendário sem legenda: a legenda vai para a Duda
    if (input.deliver && input.semLegenda && perguntaLegenda(cur)) warning = (await legendaParaDuda(supabase, cur, doc, u.name)) ?? warning;
    refresh();
    if (!input.deliver) return { ok: true, warning };
    // roteiro autônomo (a partir de janeiro): quem escreveu envia direto para o cliente, do jeito que o cliente recebe
    if (roteiroAutonomo(cur) && !cur.peer && cur.client_id) {
      const { data: c } = await supabase.from('clients').select('name, roteiro_entrega').eq('id', cur.client_id).maybeSingle();
      const cli = c as { name: string; roteiro_entrega: string | null } | null;
      if (cli) return { ok: true, warning, enviarCliente: cli.name, entrega: cli.roteiro_entrega?.trim() || undefined };
    }
    return { ok: true, warning, enviarCliente: await envioDireto(supabase, cur.client_id) };
  } catch (e) { return fail(e); }
}

/** Devolve para quem escreveu, com recado. */
export async function sendBackPedido(id: string, note: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!note.trim()) return { ok: false, error: 'Explique o que precisa ajustar.' };
  try {
    const supabase = await createClient();
    const cur = await loadPedido(supabase, id);
    if (!cur || cur.status !== 'revisao') return { ok: false, error: 'Este pedido não está mais esperando conferência.' };
    if (!canReview(u, cur)) return { ok: false, error: 'Só quem pediu confere este pedido.' };
    const back = note.trim().slice(0, 2000);
    const { error } = await supabase.from('roteiro_pedidos')
      .update({
        status: 'fazendo', back_note: back, updated_at: new Date().toISOString(),
        historico: [...(cur.historico ?? []), { tipo: 'ajuste' as const, quem: u.name, texto: back, em: new Date().toISOString() }],
      }).eq('id', id);
    if (error) throw error;
    const warning = await notifyWriter(supabase, { ...cur, back_note: back }, 'volta', u.name);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/**
 * Roteiro de vídeo conferido (Kim ou João concluem) volta para quem escreveu mandar para a cliente aprovar,
 * numa demanda nova no dia útil seguinte. Vale para todos os clientes. Se já foi enviado por mensagem, não cria.
 */
async function demandaEnviarCliente(supabase: Supa, cur: PedidoRoteiro, u: Me) {
  if (!cur.client_id || !cur.profile_id || tipoOf(cur.tipo) !== 'roteiro') return;
  const { data: pf } = await supabase.from('profiles').select('name, delivery_days').eq('id', cur.profile_id).maybeSingle();
  const pessoa = pf as { name: string; delivery_days: number[] | null } | null;
  const hoje = todayYMD();
  const due = nextWorkday(pessoa?.delivery_days?.length ? pessoa.delivery_days : [1, 2, 3, 4, 5], hoje);
  const nome = (cur.nome || pedidoTitle(cur)).replace(/^⚠️\s*Prioridade\s*·\s*/u, '').trim();
  const cli = cur.clients?.name ?? 'a cliente';
  await supabase.from('tarefas').insert({
    profile_id: cur.profile_id, assignee_name: cur.assignee_name || pessoa?.name || '', client_id: cur.client_id,
    due_date: due, status: 'fazendo', origem: 'manual', titulo: `Enviar para a cliente aprovar · ${nome}`,
    link: cur.doc_url || null, created_by: u.id, created_by_name: u.name,
    descricao: [
      `${u.name} conferiu o roteiro de ${cli}. Agora mande para a cliente aprovar.`,
      cur.doc_url ? `Roteiro: ${cur.doc_url}` : 'O roteiro está na demanda de roteiro (já concluída).',
      'Quando a cliente responder, traga o retorno (ou os ajustes) para a Kim.',
    ].join('\n\n'),
  });
}

/** Quem pode receber o texto para continuar: toda a equipe, menos a Letícia (lista aberta só quando a pessoa clica em "Passar para outra pessoa"). */
export async function equipeParaPassar(): Promise<{ id: string; nome: string }[]> {
  const u = await me();
  if (!u) return [];
  return equipeToda(await createClient());
}

export type DesignLigado = { id: string; designer: string; status: string; due: string | null };
/** Pedidos de design que já existem para este texto (criados pela esteira ou a partir dele): para avisar antes de passar a arte para outra pessoa e duplicar. */
export async function designsDoPedido(id: string): Promise<DesignLigado[]> {
  const u = await me();
  if (!u) return [];
  const supabase = await createClient();
  const cur = await loadPedido(supabase, id);
  if (!cur) return [];
  const ids = [cur.depois?.design_id].filter((x): x is string => !!x);
  const filtro = ids.length ? `pedido_id.eq.${cur.id},id.in.(${ids.join(',')})` : `pedido_id.eq.${cur.id}`;
  const { data } = await supabase.from('design_pedidos').select('id, designer_name, status, due_date').or(filtro).neq('status', 'cancelado');
  return (data ?? []).map((d) => ({ id: d.id, designer: d.designer_name || 'a designer', status: d.status, due: d.due_date }));
}

/**
 * Passar para outra pessoa continuar: a entrega de quem fez fica concluída (conta para ela)
 * e abre um pedido novo para a outra pessoa, já com o texto e o Doc, para continuar editando.
 * Se a arte ainda estava esperando o texto (esteira), ela passa a esperar a nova entrega.
 */
export async function passarPedido(input: { id: string; profileId: string; due: string; note: string; itens?: RoteiroItem[] }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!input.profileId) return { ok: false, error: 'Escolha quem continua.' };
  if (!YMD.test(input.due ?? '')) return { ok: false, error: 'Escolha o prazo.' };
  if (!(input.note ?? '').trim()) return { ok: false, error: 'Explique o que a pessoa precisa fazer.' };
  try {
    const supabase = await createClient();
    const cur = await loadPedido(supabase, input.id);
    if (!cur || cur.status !== 'revisao') return { ok: false, error: 'Este pedido não está mais esperando conferência.' };
    if (!canReview(u, cur)) return { ok: false, error: 'Só quem pediu confere este pedido.' };
    if (input.profileId === cur.profile_id) return { ok: false, error: `Para a mesma pessoa, use “Pedir ajuste”.` };
    const pessoa = (await equipeToda(supabase)).find((w) => w.id === input.profileId);
    if (!pessoa) return { ok: false, error: 'Escolha alguém da lista.' };
    const nome = pessoa.nome;
    const cheio = await checkCarga(supabase, [{ profileId: input.profileId, due: input.due, name: nome }], false);
    if (cheio) return { ok: false, error: cheio };
    const itens = filledItems(input.itens?.length ? input.itens : cur.itens ?? []);
    // a arte que ainda espera o texto vai junto com o pedido novo
    const depois = cur.depois && !cur.depois.design_id ? cur.depois : null;
    const now = new Date().toISOString();
    const quem = cur.assignee_name || 'a equipe';
    const { data, error } = await supabase.from('roteiro_pedidos').insert({
      nome: cur.nome ?? '', tipo: cur.tipo, client_id: cur.client_id, profile_id: input.profileId, assignee_name: nome,
      quantidade: cur.quantidade, ref_month: cur.ref_month, due_date: input.due, material: cur.material ?? '',
      briefing: [`Continuar o que ${quem} entregou: ${input.note.trim()}`, cur.briefing ? `Briefing original: ${cur.briefing}` : ''].filter(Boolean).join('\n\n').slice(0, 4000),
      objetivo: cur.objetivo ?? '', periodo_inicio: cur.periodo_inicio ?? null, periodo_fim: cur.periodo_fim ?? null, links: cur.links ?? '',
      itens, doc_url: cur.doc_url ?? '', peer: cur.peer, created_by: cur.created_by, created_by_name: cur.created_by_name,
      ...(depois ? { depois } : {}),
    }).select(SELECT).single();
    if (error) throw error;
    const { error: e2 } = await supabase.from('roteiro_pedidos').update({
      status: 'concluido', done_at: now, updated_at: now, sent_by: u.name, itens,
      entrega_note: [cur.entrega_note, `Passado para ${nome} continuar.`].filter(Boolean).join(' · ').slice(0, 2000),
      ...(depois ? { depois: null } : {}),
    }).eq('id', cur.id);
    if (e2) { await supabase.from('roteiro_pedidos').delete().eq('id', (data as PedidoRoteiro).id); throw e2; }
    const warning = await notifyWriter(supabase, data as PedidoRoteiro, 'nova', u.name);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Recebido: quem pediu vai usar o texto (num material, por exemplo) e não precisa mandar ao cliente. */
export async function concluirPedido(input: { id: string; itens?: RoteiroItem[]; cancelarArte?: boolean; enviadoMensagem?: boolean }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const cur = await loadPedido(supabase, input.id);
    if (!cur || cur.status !== 'revisao') return { ok: false, error: 'Este pedido não está mais esperando conferência.' };
    if (!canReview(u, cur)) return { ok: false, error: 'Só quem pediu confere este pedido.' };
    const now = new Date().toISOString();
    const { error } = await supabase.from('roteiro_pedidos').update({
      status: 'concluido', done_at: now, updated_at: now, sent_by: u.name,
      // "Enviar para o cliente" de roteiro: a mensagem vai pelo WhatsApp (copiada), não pela página de aprovação
      ...(input.enviadoMensagem ? { sent_at: now } : {}),
      ...(input.itens?.length ? { itens: filledItems(input.itens) } : {}),
    }).eq('id', cur.id);
    if (error) throw error;
    // "Cancelar envio automático e concluir": a arte que a esteira mandou para a designer é cancelada (se ela ainda não entregou)
    let warning: string | undefined;
    if (input.cancelarArte) {
      const ids = [cur.depois?.design_id].filter((x): x is string => !!x);
      const filtro = ids.length ? `pedido_id.eq.${cur.id},id.in.(${ids.join(',')})` : `pedido_id.eq.${cur.id}`;
      const { data: canc, error: e2 } = await supabase.from('design_pedidos')
        .update({ status: 'cancelado', updated_at: now })
        .or(filtro).in('status', ['aguardando', 'fazendo']).select('id');
      if (e2) throw e2;
      if (!canc?.length) warning = 'A arte já tinha sido entregue (ou não existia), então não foi cancelada.';
    }
    if (!input.enviadoMensagem) await demandaEnviarCliente(supabase, cur, u);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Link de arte (pasta ou arquivo do Drive) que alguém entregou no lugar do texto, quando a entrega é só isso. */
function linkDeArte(p: Pick<PedidoRoteiro, 'doc_url' | 'itens'>, itensIn?: RoteiroItem[]) {
  const itens = filledItems(itensIn?.length ? itensIn : p.itens ?? []);
  if (itens.length > 1) return null;
  const link = (itens[0]?.content ?? p.doc_url ?? '').trim();
  return /^https?:\/\/\S+$/i.test(link) && driveRefDe(link) ? link : null;
}

/**
 * A arte (ex.: "passar para a Brenda fazer a arte") entregue aqui vai como post de verdade, com as imagens,
 * e não como texto. Se a mesma arte já está numa demanda de Design, usa ela (e não manda duas vezes).
 */
async function enviarSeForArte(supabase: Supa, u: Me, p: PedidoRoteiro, itensIn?: RoteiroItem[]): Promise<Result | null> {
  const link = linkDeArte(p, itensIn);
  if (!link || !p.client_id) return null;
  const now = new Date().toISOString();
  const concluir = (postIds: string[], nota: string) => supabase.from('roteiro_pedidos').update({
    status: postIds.length ? 'enviado' : 'concluido', ...(postIds.length ? { sent_at: now, post_ids: postIds } : { done_at: now }),
    sent_by: u.name, updated_at: now, entrega_note: [p.entrega_note, nota].filter(Boolean).join(' · ').slice(0, 2000),
  }).eq('id', p.id);

  // mesma arte já numa demanda de Design (de qualquer cliente: evita mandar duas vezes)
  const { data: designs } = await supabase.from('design_pedidos').select('id, post_id, client_id')
    .eq('arte_url', link).neq('status', 'cancelado').order('post_id', { nullsFirst: false }).limit(5);
  const lista = (designs ?? []) as { id: string; post_id: string | null; client_id: string | null }[];
  const d = lista.find((x) => x.post_id) ?? lista.find((x) => x.client_id === p.client_id);
  if (d?.post_id) {
    await concluir([], 'A arte já tinha ido para o cliente pela demanda de Design.');
    refresh();
    return { ok: true, warning: 'Essa arte já tinha sido enviada pela demanda de Design: não mandei de novo, só marquei como recebida.' };
  }
  if (d) {
    const r = await enviarArteDireto(d.id);
    if (!r.ok) return r;
    await concluir(r.postId ? [r.postId] : [], 'Enviada pela demanda de Design.');
    refresh();
    return r;
  }

  const baixou = await baixarArte(link, 'Baixe e suba pelo upload.');
  if (!baixou.ok) return baixou;
  const video = baixou.arquivos.every((f) => f.type.startsWith('video/'));
  const format = baixou.arquivos.length > 1 ? 'carrossel' : video ? 'reels' : 'arte';
  const title = (p.nome || pedidoTitle(p)).replace(/^⚠️\s*Prioridade\s*·\s*/u, '').trim() || 'Arte';
  const postId = await criarPostComArte(supabase, {
    clientId: p.client_id, title, format, caption: '', date: null, createdBy: u.id, arquivos: baixou.arquivos,
  });
  await supabase.from('activity_logs').insert({ client_id: p.client_id, post_id: postId, type: 'enviado', actor: u.name, action_text: `${u.name} enviou ${title}` });
  await concluir([postId], '');
  refresh();
  revalidatePath(`/dashboard/clientes/${p.client_id}`);
  return { ok: true, warning: 'Foi como arte, sem legenda e sem data: se precisar, complete no post.' };
}

/**
 * "Enviar para o cliente": cada texto vira um material de texto no link de aprovação do cliente
 * (marcado como pedido de texto: não entra em Agendamento, termômetro nem relatórios).
 */
export async function sendPedidoToClient(input: { id: string; itens: RoteiroItem[] }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim ou o João enviam para o cliente.' };
  try {
    const supabase = await createClient();
    const p = await loadPedido(supabase, input.id);
    if (!p) return { ok: false, error: 'Pedido não encontrado.' };
    if (p.status !== 'revisao') return { ok: false, error: 'Este pedido não está em revisão.' };
    if (!p.client_id) return { ok: false, error: 'Este pedido não é de um cliente: marque como recebido.' };
    const arte = await enviarSeForArte(supabase, u, p, input.itens);
    if (arte) return arte;
    const t = TIPOS[tipoOf(p.tipo)];
    let itens = filledItems(input.itens?.length ? input.itens : p.itens)
      .map((i) => ({ title: i.title.trim().slice(0, 200), content: i.content.slice(0, 20000) }));
    if (!itens.length && p.doc_url) itens = [{ title: '', content: p.doc_url }];
    // direcionamento de stories: vai só o link do Doc (com objetivo e período para o cliente se situar)
    if (soDoc(p.tipo)) {
      if (!p.doc_url) return { ok: false, error: 'Falta o link do Google Doc.' };
      itens = [{
        title: '',
        content: [p.objetivo ? `Objetivo: ${p.objetivo}` : '', p.periodo_inicio || p.periodo_fim ? `Sequência: ${periodoLabel(p.periodo_inicio, p.periodo_fim)}` : '', p.doc_url].filter(Boolean).join('\n'),
      }];
    }
    if (!itens.length) return { ok: false, error: 'Não há texto para enviar.' };
    const fallback = (k: number) => [t.item, itens.length > 1 ? String(k + 1) : '', p.material || (p.tipo === 'roteiro' ? monthLabel(p.ref_month) : p.tipo === 'stories' ? `de stories ${periodoLabel(p.periodo_inicio, p.periodo_fim)}` : '')].filter(Boolean).join(' ');
    const rows = itens.map((i, k) => ({
      client_id: p.client_id, format: 'texto', created_by: u.id, is_roteiro: true,
      title: (i.title || fallback(k)).slice(0, 200),
      caption: i.content + (p.doc_url && i.content !== p.doc_url && !soDoc(p.tipo) && k === 0 ? `\n\nDocumento: ${p.doc_url}` : ''),
    }));
    const { data: posts, error } = await supabase.from('posts').insert(rows).select('id, title');
    if (error) throw error;
    await supabase.from('activity_logs').insert((posts ?? []).map((x) => ({
      client_id: p.client_id, post_id: x.id, type: 'enviado', actor: u.name, action_text: `${u.name} enviou ${t.one} ${x.title}`,
    })));
    const now = new Date().toISOString();
    const { error: e2 } = await supabase.from('roteiro_pedidos').update({
      status: 'enviado', itens, sent_at: now, sent_by: u.name, post_ids: (posts ?? []).map((x) => x.id as string), updated_at: now,
    }).eq('id', p.id);
    if (e2) throw e2;
    refresh();
    revalidatePath(`/dashboard/clientes/${p.client_id}`);
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function cancelPedido(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const cur = await loadPedido(supabase, id);
    if (!cur) return { ok: false, error: 'Pedido não encontrado.' };
    if (!(u.reviewer || cur.created_by === u.id)) return { ok: false, error: 'Só quem pediu (ou a Kim e o João) cancela.' };
    const { error } = await supabase.from('roteiro_pedidos').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('id', id).in('status', ['fazendo', 'revisao']);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Demanda fixa (criar ou mudar). Já cria o pedido deste mês se ainda não existir. */
export async function saveFixo(input: { id?: string; clientId: string; profileId: string; quantidade: number; dueDay: number; briefing: string; active: boolean }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim ou o João mudam as demandas fixas.' };
  const q = Math.round(Number(input.quantidade));
  const d = Math.round(Number(input.dueDay));
  if (!input.clientId || !input.profileId) return { ok: false, error: 'Escolha o cliente e quem escreve.' };
  if (!(q >= 1 && q <= 60)) return { ok: false, error: 'Quantidade entre 1 e 60.' };
  if (!(d >= 1 && d <= 28)) return { ok: false, error: 'O prazo é um dia entre 1 e 28.' };
  try {
    const supabase = await createClient();
    const values = { client_id: input.clientId, profile_id: input.profileId, quantidade: q, due_day: d, briefing: input.briefing.trim().slice(0, 4000), active: input.active };
    const { data, error } = input.id
      ? await supabase.from('roteiro_fixos').update(values).eq('id', input.id).select('*').single()
      : await supabase.from('roteiro_fixos').insert({ ...values, created_by_name: u.name }).select('*').single();
    if (error) throw error.code === '23505' ? new Error('Este cliente já tem demanda fixa com essa pessoa. Edite a que existe.') : error;
    let warning: string | undefined;
    if (values.active) {
      const per = fixoPeriod(currentMonth(), d);
      const { data: prof } = await supabase.from('profiles').select('name, nickname').eq('id', input.profileId).maybeSingle();
      const { data: made } = await supabase.from('roteiro_pedidos').upsert({
        client_id: input.clientId, profile_id: input.profileId, assignee_name: prof ? writerName(prof as { name: string; nickname: string | null }) : '',
        quantidade: q, briefing: values.briefing, fixo_id: data.id, created_by_name: 'Demanda fixa', ...per,
      }, { onConflict: 'fixo_id,ref_month', ignoreDuplicates: true }).select(SELECT);
      if (made?.length) warning = await notifyWriter(supabase, made[0] as PedidoRoteiro, 'nova', u.name);
    }
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

export async function deleteFixo(id: string): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim ou o João mudam as demandas fixas.' };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('roteiro_fixos').delete().eq('id', id);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

